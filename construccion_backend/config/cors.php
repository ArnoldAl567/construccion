<?php

$configuredOrigins = array_map(
    fn (string $value): string => rtrim(trim($value), '/'),
    explode(',', (string) env(
        'CORS_ALLOWED_ORIGINS',
        'http://localhost:4200,http://127.0.0.1:4200'
    )),
);

$frontendOrigin = rtrim(trim((string) env(
    'FRONTEND_URL',
    'https://grupo-alvarez.vercel.app'
)), '/');

$allowedOrigins = array_values(array_unique(array_filter([
    ...$configuredOrigins,
    $frontendOrigin,
])));

return [
    'paths' => ['api/*', 'up'],
    'allowed_methods' => ['*'],
    'allowed_origins' => $allowedOrigins,
    'allowed_origins_patterns' => [],
    'allowed_headers' => ['*'],
    'exposed_headers' => [],
    'max_age' => 86400,
    'supports_credentials' => false,
];
