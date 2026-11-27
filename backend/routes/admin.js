const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const authMiddleware = require('../middlewares/authMiddleware');
const rateLimit = require('express-rate-limit');

// Escudo Anti Fuerza Bruta (10 intentos fallidos cada 15 min; logins exitosos no cuentan)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 10, // 10 intentos fallidos permitidos
    skipSuccessfulRequests: true,
    message: { error: 'Demasiados intentos fallidos. Por razones de seguridad, aguardá 15 minutos antes de volver a intentar.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Límite para recuperación de contraseña (máx 5 solicitudes por hora por IP)
const recoveryLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: { error: 'Demasiadas solicitudes de recuperación de contraseña. Por favor, aguardá una hora antes de reintentar.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Límite para verificación de OTP (máx 5 intentos erróneos cada 15 min)
const otpConfirmLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { error: 'Demasiados intentos de verificación de PIN. Por razones de seguridad, aguardá 15 minutos.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Validar login y devolver JWT
router.post('/login', loginLimiter, adminController.login);

// Rutas de contraseña (públicas)
router.post('/forgot-password', recoveryLimiter, adminController.forgotPassword);
router.post('/reset-password', adminController.resetPassword);

// Rutas protegidas (Requieren enviar token Bearer)
router.get('/dashboard', authMiddleware, adminController.getDashboard);
router.get('/clientes', authMiddleware, adminController.getAllClientes);
router.get('/clientes/excel', authMiddleware, adminController.exportClientesExcel);
router.get('/pedidos/excel', authMiddleware, adminController.exportPedidosExcel);
router.get('/configuracion', authMiddleware, adminController.getConfiguracion);
router.put('/configuracion', authMiddleware, adminController.updateConfiguracion);
router.get('/novedades', authMiddleware, adminController.getNovedades);

// Flujo de Cambio de Contraseña de 2 Pasos (OTP)
router.post('/change-password', authMiddleware, adminController.changePassword); // (Legacy o Fallback)
router.post('/request-change-otp', authMiddleware, adminController.requestChangeOtp);
router.post('/confirm-change-otp', authMiddleware, otpConfirmLimiter, adminController.confirmChangeOtp);

// [NUEVO] Gestión de Administradores
router.get('/usuarios', authMiddleware, adminController.getAllAdmins);
router.post('/usuarios', authMiddleware, adminController.createAdmin);
router.delete('/usuarios/:id', authMiddleware, adminController.deleteAdmin);

// [NUEVO] Rutas de Correo Argentino (Envios)
router.post('/pedidos/:id/generar-envio', authMiddleware, adminController.generarEnvio);
// router.get('/pedidos/:id/etiqueta', authMiddleware, adminController.getEtiqueta);

module.exports = router;
