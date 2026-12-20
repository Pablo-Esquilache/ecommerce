const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Pedido = require('../models/Pedido');

// Validar el retorno de MP (el cliente vuelve de pagar a nuestra tienda)
// NOTA DE SEGURIDAD: Esta ruta pública sólo redirige al usuario a la vista frontend correspondiente.
// NUNCA debe marcar el pedido como pagado ni enviar correos de confirmación / descargas;
// esa responsabilidad pertenece exclusivamente al webhook oficial verificado (POST /mercadopago).
router.get('/mercadopago/return', async (req, res) => {
    try {
        const rawStatus = req.query.status;
        const collectionStatus = req.query.collection_status;
        const externalRef = req.query.external_reference; 
        
        const isApproved = (
            rawStatus === 'success' ||
            rawStatus === 'approved' ||
            collectionStatus === 'approved' ||
            (Array.isArray(rawStatus) && rawStatus.some(s => s === 'success' || s === 'approved'))
        );

        if (isApproved) {
            return res.redirect(`/?pago=exitoso&pedido=${externalRef || ''}`);
        }
        
        const isPending = (
            rawStatus === 'pending' ||
            collectionStatus === 'pending' ||
            collectionStatus === 'in_process'
        );
        if (isPending) {
            return res.redirect(`/?pago=pendiente&pedido=${externalRef || ''}`);
        }

        // Redirigir al Frontend indicando fallo
        return res.redirect(`/?pago=fallido&pedido=${externalRef || ''}`);
    } catch (error) {
        console.error("Error procesando retorno de Mercado Pago:", error);
        res.redirect('/?pago=error');
    }
});

// Endpoint Oficial de Webhooks (POST) - Seguridad Criptográfica y Fulfilling Atómico
router.post('/mercadopago', async (req, res) => {
    try {
        const queryType = req.query.type || req.query.topic;
        const bodyType = req.body.type || req.body.action;
        const topic = queryType || bodyType;
        const dataId = req.query['data.id'] || (req.body.data && req.body.data.id);

        if (topic === 'payment' && dataId) {
            // --- 1. SEGURIDAD HMAC-SHA256 ---
            const xSignature = req.headers['x-signature'];
            const xRequestId = req.headers['x-request-id'];

            const secret = process.env.MP_WEBHOOK_SECRET;
            const isExplicitDev = process.env.NODE_ENV === 'development';

            if (!secret && !isExplicitDev) {
                console.error('🚨 [Webhooks] MP_WEBHOOK_SECRET es obligatorio y no está configurado.');
                return res.status(500).send('Webhook no configurado');
            }

            if (!secret && isExplicitDev) {
                console.warn('⚠️ [Webhooks] MP_WEBHOOK_SECRET no configurado. Modo desarrollo activo: procesando sin verificación criptográfica.');
            } else {
                if (!xSignature || !xRequestId) {
                    console.error('🚨 [Webhooks] ¡ALERTA! Request sin cabeceras de firma de MP.');
                    return res.status(401).send('Firma faltante');
                }
                const tsPart = xSignature.split(',').find(p => p.trim().startsWith('ts='));
                const v1Part = xSignature.split(',').find(p => p.trim().startsWith('v1='));
                if (!tsPart || !v1Part) {
                    console.error('🚨 [Webhooks] ¡ALERTA! Formato de firma inválido.');
                    return res.status(401).send('Formato de firma inválido');
                }
                const ts = tsPart.split('=')[1];
                const v1 = v1Part.split('=')[1];
                const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
                const hmac = crypto.createHmac('sha256', secret);
                const digest = hmac.update(manifest).digest('hex');

                const a = Buffer.from(digest, 'hex');
                const b = Buffer.from(v1, 'hex');
                if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
                    console.error('🚨 [Webhooks] ¡ALERTA! Firma de MercadoPago inválida. Posible ataque evadido.');
                    return res.status(401).send('Firma inválida');
                }
            }

            // --- 2. CONSULTA Y FULFILLMENT ---
            console.log(`[Webhooks] Verificando pago original ID: ${dataId} en Mercado Pago...`);
            const axios = require('axios');

            const ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN || process.env.MERCADOPAGO_ACCESS_TOKEN;
            const response = await axios.get(`https://api.mercadopago.com/v1/payments/${dataId}`, {
                headers: { 'Authorization': `Bearer ${ACCESS_TOKEN}` }
            });

            const paymentInfo = response.data;
            console.log(`[Webhooks] Status Real: ${paymentInfo.status} para la referencia (Pedido ID) ${paymentInfo.external_reference}`);

            if (paymentInfo.status === 'approved' && paymentInfo.external_reference) {
                const pedidoDetails = await Pedido.getById(paymentInfo.external_reference);
                if (!pedidoDetails) {
                    console.error(`🚨 [Webhooks] Pedido no encontrado para referencia: ${paymentInfo.external_reference}`);
                    return res.status(404).send('Pedido no encontrado');
                }

                // Validar moneda estricta ARS y coincidencia exacta del importe (±$0.01 por redondeo)
                if (paymentInfo.currency_id !== 'ARS') {
                    console.error(`🚨 [Webhooks] ALERTA DE SEGURIDAD: Moneda inválida o ausente (${paymentInfo.currency_id}) en Pedido #${pedidoDetails.id}.`);
                    return res.status(400).send('Moneda no soportada');
                }

                const montoCobrado = Number(paymentInfo.transaction_amount);
                const totalEsperado = Number(pedidoDetails.total);

                if (isNaN(montoCobrado) || Math.abs(montoCobrado - totalEsperado) > 0.01) {
                    console.error(`🚨 [Webhooks] ALERTA DE SEGURIDAD: Discrepancia de monto en Pedido #${pedidoDetails.id}. Esperado: ${totalEsperado}, Cobrado: ${montoCobrado}`);
                    return res.status(400).send('Monto abonado inconsistente con el total del pedido');
                }

                // 1. Caso borde: Pago sobre pedido ya cancelado (evitar doble venta de obra única)
                if (pedidoDetails.estado === 'cancelado') {
                    console.warn(`🚨 [Webhooks] ALERTA: Llegó pago aprobado para el Pedido #${pedidoDetails.id} que se encuentra CANCELADO.`);
                    const emailService = require('../services/emailService');
                    await emailService.enviarAlertaPagoPedidoCancelado(pedidoDetails, paymentInfo);
                    return res.status(200).send('Pago recibido para pedido cancelado; administrador notificado.');
                }

                // 2. Actualización atómica condicional: sólo cambia a 'pagado' si está en 'pendiente'
                const pedidoActualizado = await Pedido.marcarComoPagado(paymentInfo.external_reference);

                // 3. Despachar correos si cambió a pagado O si el email al cliente no se había podido enviar previamente
                const debeEnviarEmail = Boolean(pedidoActualizado) || (pedidoDetails.estado === 'pagado' && !pedidoDetails.email_pago_enviado);

                if (debeEnviarEmail) {
                    console.log(`✅ [Webhooks] Procesando despacho de emails para Orden #${paymentInfo.external_reference}...`);
                    
                    const emailService = require('../services/emailService');
                    const emailPromises = [];
                    
                    if (pedidoActualizado) {
                        emailPromises.push(emailService.enviarCorreoNuevaVentaAdmin(pedidoDetails));
                    }
                    
                    let clienteEmailIndex = -1;
                    if (pedidoDetails.email && !pedidoDetails.email_pago_enviado) {
                        clienteEmailIndex = emailPromises.length;
                        emailPromises.push(emailService.enviarCorreoPago(pedidoDetails.email, pedidoDetails));
                    }

                    let timerId;
                    const results = await Promise.race([
                        Promise.allSettled(emailPromises),
                        new Promise(r => {
                            timerId = setTimeout(() => {
                                console.warn('⚠️ [Webhooks POST] Despacho de emails superó tiempo límite');
                                r(null);
                            }, 4500);
                        })
                    ]);
                    if (timerId) clearTimeout(timerId);

                    // Si se intentó el correo de pago al cliente, verificar EXCLUSIVAMENTE su resultado real (no simulado)
                    if (clienteEmailIndex !== -1) {
                        const clienteResult = (Array.isArray(results) && results[clienteEmailIndex]) ? results[clienteEmailIndex] : null;
                        if (clienteResult && clienteResult.status === 'fulfilled' && !clienteResult.value?.simulated) {
                            await Pedido.marcarEmailPagoEnviado(pedidoDetails.id);
                            console.log(`✉️ [Webhooks] Pedido #${pedidoDetails.id} registrado con email_pago_enviado = true`);
                        } else if (clienteResult && clienteResult.status === 'fulfilled' && clienteResult.value?.simulated) {
                            console.warn(`⚠️ [Webhooks] Correo al cliente simulado en modo desarrollo para Pedido #${pedidoDetails.id}; no se marca email_pago_enviado.`);
                        } else {
                            const razonFallo = clienteResult?.reason || new Error('Timeout o fallo al despachar correo de pago al cliente');
                            console.error(`❌ [Webhooks] Falló o venció el despacho de correo al cliente para Pedido #${pedidoDetails.id}:`, razonFallo);
                            if (process.env.SENTRY_DSN) {
                                try {
                                    const Sentry = require('@sentry/node');
                                    Sentry.captureException(razonFallo);
                                } catch (_) {}
                            }
                            // Si el correo del cliente falló, responder 500 para forzar el reintento automático del webhook por Mercado Pago
                            return res.status(500).send('Error enviando correo de confirmación al cliente; solicitando reintento a Mercado Pago.');
                        }
                    }
                } else {
                    console.log(`ℹ️ [Webhooks] Orden #${paymentInfo.external_reference} ya se encontraba pagada y notificada previamente.`);
                }
            }
        } else {
             console.log("Notificación MP ignorada o no es un pago. Type:", topic);
        }

        // Respondemos 200 OK a Mercado Pago DESPUÉS de haber procesado y enviado los correos
        res.status(200).send('Webhook recibido');

    } catch (error) {
        console.error("Error crítico en el receptor POST de Webhooks MP:", error);
        if (process.env.SENTRY_DSN) {
            try {
                const Sentry = require('@sentry/node');
                Sentry.captureException(error);
            } catch (_) {}
        }
        res.status(500).send('Error interno');
    }
});

module.exports = router;
