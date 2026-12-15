// Entorno local alterno: el backend corre en 3001 porque el 3000 puede estar ocupado.
export const environment = {
    production: false,
    isDemo: true,
    apiUrl: 'http://localhost:3001',
    demoCredentials: { email: 'demo@jysoluciones.tech', password: 'Demo2026!' } as { email: string; password: string } | null,
    supabaseUrl: '',
    supabaseAnonKey: ''
};
