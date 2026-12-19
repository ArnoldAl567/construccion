import { Injectable, signal } from '@angular/core';

export interface SolicitudIngreso {
  obraId: number;
  clienteId?: number | null;
  monto?: number | null;
  estado?: 'pendiente' | 'pagado';
  trabajoAdicionalId?: number | null;
  observacion?: string;
}

@Injectable({ providedIn: 'root' })
export class SolicitudesFormularioService {
  readonly nuevoIngreso = signal<SolicitudIngreso | null>(null);

  solicitarIngreso(solicitud: SolicitudIngreso): void {
    this.nuevoIngreso.set(solicitud);
  }

  consumirIngreso(): void {
    this.nuevoIngreso.set(null);
  }
}
