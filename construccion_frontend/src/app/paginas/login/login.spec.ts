import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../nucleo/configuracion/api.config';
import { LoginComponent } from './login';

describe('LoginComponent', () => {
  it('envia las credenciales directamente y evita solicitudes duplicadas', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    const fixture = TestBed.createComponent(LoginComponent);
    const login = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    login.loginForm.patchValue({ usuario: ' usuario-prueba ', contrasena: 'clave-prueba' });

    login.iniciarSesion();
    login.iniciarSesion();

    http.expectNone(`${API_URL}/salud`);
    const solicitud = http.expectOne({ method: 'POST', url: `${API_URL}/autenticacion/iniciar-sesion` });
    expect(solicitud.request.body.usuario).toBe('usuario-prueba');
    expect(login.cargando()).toBeTrue();

    solicitud.flush({ mensaje: 'Credenciales incorrectas.' }, { status: 401, statusText: 'Unauthorized' });
    expect(login.cargando()).toBeFalse();
    expect(login.mensaje()).toBe('Credenciales incorrectas.');
    http.verify();
  });
});
