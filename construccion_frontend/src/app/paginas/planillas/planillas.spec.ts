import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Obra, Planilla } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';
import { PlanillasComponent } from './planillas';

describe('PlanillasComponent', () => {
  const pendiente: Planilla = {
    id: 1, periodo: 'Semana 1', obraId: 9, obra: 'Obra de prueba',
    trabajadores: 1, total: 850, estado: 'Pendiente',
    fechaInicio: '2026-07-06', fechaFin: '2026-07-11',
  };
  const pagada: Planilla = { ...pendiente, id: 2, periodo: 'Semana 2', estado: 'Pagada' };
  let fixture: ComponentFixture<PlanillasComponent>;
  let elemento: HTMLElement;
  let eliminarPlanilla: jasmine.Spy;
  let obtenerPlanilla: jasmine.Spy;

  beforeEach(() => {
    eliminarPlanilla = jasmine.createSpy('eliminarPlanilla').and.returnValue(of('Eliminada'));
    obtenerPlanilla = jasmine.createSpy('obtenerPlanilla').and.returnValue(of({ planilla: pendiente, detalles: [] }));
    TestBed.configureTestingModule({
      imports: [PlanillasComponent],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: DatosConstruccionService,
          useValue: {
            obras: signal([{ id: 9, nombre: 'Obra de prueba' } as Obra]),
            planillasListado: signal([pendiente, pagada]),
            paginaPlanillas: signal({ pagina: 1, ultimaPagina: 1, total: 2 }),
            cargarPaginaPlanillas: jasmine.createSpy('cargarPaginaPlanillas'),
            trabajadores: signal([]),
            obtenerPlanillasPorObra: () => of([pendiente, pagada]),
            obtenerPlanilla,
            eliminarPlanilla,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PlanillasComponent);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('solo muestra la columna Obra cuando no hay una obra seleccionada', () => {
    const columnas = () => Array.from(elemento.querySelectorAll('thead th'), (th) => th.textContent?.trim());
    expect(columnas()).toContain('Obra');

    fixture.componentRef.setInput('obraPlanillasSeleccionadaId', 9);
    fixture.detectChanges();

    expect(columnas()).not.toContain('Obra');
    expect(elemento.querySelector('.table-panel h2')?.textContent).toContain('Obra de prueba');
    expect(elemento.querySelector('tbody tr')?.children.length).toBe(columnas().length);
  });

  it('solo ofrece eliminar en la fila pendiente y espera la confirmacion', () => {
    const filas = elemento.querySelectorAll('tbody tr');
    const selector = 'button[aria-label="Eliminar planilla"]';
    expect(filas[1].querySelector(selector)).toBeNull();
    filas[0].querySelector<HTMLButtonElement>(selector)?.click();
    fixture.detectChanges();

    expect(elemento.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(eliminarPlanilla).not.toHaveBeenCalled();

    elemento.querySelector<HTMLButtonElement>('[role="alertdialog"] .danger-button')?.click();
    fixture.detectChanges();

    expect(eliminarPlanilla).toHaveBeenCalledOnceWith(pendiente.id);
    expect(elemento.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('solo ofrece editar en la fila pendiente y carga sus datos en el modal', () => {
    const filas = elemento.querySelectorAll('tbody tr');
    const selector = 'button[aria-label="Editar planilla"]';
    expect(filas[1].querySelector(selector)).toBeNull();
    filas[0].querySelector<HTMLButtonElement>(selector)?.click();
    fixture.detectChanges();

    expect(obtenerPlanilla).toHaveBeenCalledOnceWith(pendiente.id);
    expect(elemento.querySelector('#titulo-form-planilla')?.textContent).toContain('Editar planilla semanal');
    expect(fixture.componentInstance.formulario.getRawValue()).toEqual({
      obraId: pendiente.obraId,
      fechaInicio: pendiente.fechaInicio!,
      fechaFin: pendiente.fechaFin!,
    });
  });

  it('no abre el formulario si la planilla fue pagada desde que se cargo la lista', () => {
    obtenerPlanilla.and.returnValue(of({ planilla: { ...pendiente, estado: 'Pagada' }, detalles: [] }));

    elemento.querySelector<HTMLButtonElement>('button[aria-label="Editar planilla"]')?.click();
    fixture.detectChanges();

    expect(obtenerPlanilla).toHaveBeenCalledOnceWith(pendiente.id);
    expect(elemento.querySelector('#titulo-form-planilla')).toBeNull();
  });
});
