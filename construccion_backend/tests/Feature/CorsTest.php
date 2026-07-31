<?php

it('permite solicitudes desde un origen configurado', function () {
    $this->withHeader('Origin', 'https://construct-control.vercel.app')
        ->get('/up')
        ->assertOk()
        ->assertHeader('Access-Control-Allow-Origin', 'https://construct-control.vercel.app');
});

it('permite solicitudes desde el dominio principal del frontend', function () {
    $this->withHeader('Origin', 'https://grupo-alvarez.vercel.app')
        ->get('/up')
        ->assertOk()
        ->assertHeader('Access-Control-Allow-Origin', 'https://grupo-alvarez.vercel.app');
});

it('no autoriza origenes que no estan configurados', function () {
    $this->withHeader('Origin', 'https://sitio-no-autorizado.example')
        ->get('/up')
        ->assertOk()
        ->assertHeaderMissing('Access-Control-Allow-Origin');
});

it('responde las solicitudes preflight de la API', function () {
    $this->withHeaders([
        'Origin' => 'https://grupo-alvarez.vercel.app',
        'Access-Control-Request-Method' => 'POST',
    ])->options('/api/v1/autenticacion/iniciar-sesion')
        ->assertNoContent()
        ->assertHeader('Access-Control-Allow-Origin', 'https://grupo-alvarez.vercel.app')
        ->assertHeader('Access-Control-Allow-Methods', 'POST');
});
