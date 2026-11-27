-- Migración aditiva e idempotente para actualizar tiendas ya desplegadas al nuevo esquema de main
-- Ejecutar en Supabase SQL Editor o psql sin perder datos existentes.

-- 1. Administradores (OTP con expiración y reset token)
ALTER TABLE "administradores" ADD COLUMN IF NOT EXISTS "otp_code" VARCHAR(10);
ALTER TABLE "administradores" ADD COLUMN IF NOT EXISTS "otp_expires" TIMESTAMP;
ALTER TABLE "administradores" ADD COLUMN IF NOT EXISTS "reset_token" VARCHAR(255);
ALTER TABLE "administradores" ADD COLUMN IF NOT EXISTS "reset_token_expires" TIMESTAMP;

-- 2. Productos (estado activo)
ALTER TABLE "productos" ADD COLUMN IF NOT EXISTS "activo" BOOLEAN DEFAULT true;

-- 3. Pedidos (método de envío, snapshot de dirección congelado y control de reintento de email)
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "metodo_envio" VARCHAR(100);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "tracking_number" VARCHAR(255);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "direccion_envio" VARCHAR(255);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "ciudad_envio" VARCHAR(100);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "provincia_envio" VARCHAR(100);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "cp_envio" VARCHAR(20);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "nombre_receptor" VARCHAR(200);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "telefono_receptor" VARCHAR(50);
ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "email_pago_enviado" BOOLEAN DEFAULT FALSE;

-- 4. Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_id ON pedidos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_estado ON pedidos(estado);
CREATE INDEX IF NOT EXISTS idx_detalles_pedido_id ON detalles_pedido(pedido_id);
CREATE INDEX IF NOT EXISTS idx_detalles_producto_id ON detalles_pedido(producto_id);
CREATE INDEX IF NOT EXISTS idx_productos_categoria ON productos(categoria);
CREATE INDEX IF NOT EXISTS idx_productos_subcategoria ON productos(subcategoria);
CREATE INDEX IF NOT EXISTS idx_pedidos_tracking ON pedidos(tracking_number);

-- 5. Hardening Supabase PostgREST (todo el tráfico pasa por el backend Express)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
