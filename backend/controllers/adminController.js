const Admin = require('../models/Admin');
const Cliente = require('../models/Cliente');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const crypto = require('crypto');
const emailService = require('../services/emailService');

const passwordValida = p => typeof p === 'string' && p.length >= 10 && p.length <= 72;

const adminController = {
  login: async (req, res) => {
    try {
      const { email, password } = req.body;
      const admin = await Admin.getByEmail(email);

      if (!admin) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }

      const match = await bcrypt.compare(password, admin.password);
      if (!match) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }

      const token = jwt.sign(
        { id: admin.id, email: admin.email, rol: 'admin' },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
      );

      res.json({ success: true, token, nombre: admin.nombre });
    } catch (error) {
      console.error("Login Error: ", error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  },

  getDashboard: async (req, res) => {
    try {
      const stats = await Admin.getDashboardStats();
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: 'Error al obtener métricas del dashboard' });
    }
  },

  getAllClientes: async (req, res) => {
    try {
      const clientes = await Cliente.getAll();
      res.json(clientes);
    } catch (error) {
      res.status(500).json({ error: 'Error al obtener clientes' });
    }
  },

  exportClientesExcel: async (req, res) => {
    try {
      const clientes = await Cliente.getAll();
      const xlsx = require('xlsx');

      const datosExcel = clientes.map(c => ({
        ID: c.id,
        Nombre: c.nombre,
        Apellido: c.apellido,
        Email: c.email,
        Teléfono: c.telefono || '',
        Género: c.genero || '',
        "DNI/CUIL": c.dni_cuil || '',
        Creado: new Date(c.creado_en || Date.now()).toLocaleDateString('es-AR')
      }));

      const ws = xlsx.utils.json_to_sheet(datosExcel);
      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, ws, "Clientes");

      const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

      res.setHeader('Content-Disposition', 'attachment; filename="clientes.xlsx"');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return res.send(buffer);
    } catch (error) {
      console.error('Error exportando excel', error);
      res.status(500).json({ error: 'Error al exportar clientes' });
    }
  },

  exportPedidosExcel: async (req, res) => {
    try {
      const Pedido = require('../models/Pedido');
      const pedidos = await Pedido.getAll();
      const xlsx = require('xlsx');

      const { estado, tipo, producto_id } = req.query;

      const pedidosFiltrados = pedidos.filter(p => {
        if (estado && p.estado !== estado) return false;
        if (tipo) {
          const matchTipo = (p.items || []).some(it => it.tipo_producto === tipo);
          if (!matchTipo) return false;
        }
        if (producto_id) {
          const matchProd = (p.items || []).some(it => String(it.producto_id) === String(producto_id));
          if (!matchProd) return false;
        }
        return true;
      });

      const datosExcel = [];
      pedidosFiltrados.forEach(p => {
        const fecha = new Date(p.creado_en || p.fecha_creacion || Date.now()).toLocaleDateString('es-AR');
        let itemsAExportar = p.items && p.items.length > 0 ? p.items : [null];

        if (tipo) {
          const matchItems = itemsAExportar.filter(it => it && it.tipo_producto === tipo);
          if (matchItems.length > 0) itemsAExportar = matchItems;
        }
        if (producto_id) {
          const matchItems = itemsAExportar.filter(it => it && String(it.producto_id) === String(producto_id));
          if (matchItems.length > 0) itemsAExportar = matchItems;
        }

        itemsAExportar.forEach(item => {
          const tipoLabel = item && item.tipo_producto === 'digital' ? 'Producto Digital' : 'Producto Físico';

          datosExcel.push({
            "Nº Pedido": p.id,
            "Fecha": fecha,
            "Cliente": p.cliente_nombre || '',
            "Email": p.cliente_email || '',
            "Teléfono": p.cliente_telefono || '',
            "Producto": item ? item.producto_nombre : 'Varios',
            "Tipo": tipoLabel,
            "Cantidad": item ? item.cantidad : 1,
            "Precio Unitario": item ? item.precio_unitario : p.total,
            "Monto Total Pedido": p.total,
            "Estado": (p.estado || '').toUpperCase(),
            "Método de Pago": p.metodo_pago || '',
            "Método de Envío": p.metodo_envio || '',
            "Provincia": p.cliente_provincia || '',
            "Ciudad": p.cliente_ciudad || ''
          });
        });
      });

      const ws = xlsx.utils.json_to_sheet(datosExcel);
      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, ws, "Pedidos");

      const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

      res.setHeader('Content-Disposition', 'attachment; filename="pedidos.xlsx"');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return res.send(buffer);
    } catch (error) {
      console.error('Error exportando pedidos a excel', error);
      res.status(500).json({ error: 'Error al exportar pedidos' });
    }
  },

  getConfiguracion: async (req, res) => {
    try {
      const { rows } = await db.query('SELECT * FROM configuracion WHERE id = 1');
      res.json(rows[0] || {});
    } catch (e) {
      console.error('Error obteniendo configuracion completa para admin:', e);
      res.status(500).json({ error: 'Error del servidor' });
    }
  },

  updateConfiguracion: async (req, res) => {
    try {
      const {
        email, telefono, direccion, admin_nombre, email_admin,
        instagram_activo, instagram_url, facebook_activo, facebook_url,
        tiktok_activo, tiktok_url, twitter_activo, twitter_url,
        banner_activo, banner_texto,
        descuento_activo, descuento_porcentaje,
        envio_gratis_activo, envio_gratis_limite,
        banco_nombre, banco_titular, banco_cuit, banco_cbu, banco_alias,
        banco_usd_nombre, banco_usd_titular, banco_usd_cuit, banco_usd_cbu, banco_usd_alias,
        correo_activo, correo_cp, correo_customer_id
      } = req.body;

      await db.query('INSERT INTO configuracion (id) VALUES (1) ON CONFLICT (id) DO NOTHING');

      const query = `
        UPDATE configuracion
        SET
          email = $1, telefono = $2, direccion = $3, admin_nombre = $4,
          instagram_activo = $5, instagram_url = $6, facebook_activo = $7, facebook_url = $8,
          tiktok_activo = $9, tiktok_url = $10, twitter_activo = $11, twitter_url = $12,
          banner_activo = $13, banner_texto = $14,
          descuento_activo = $15, descuento_porcentaje = $16,
          envio_gratis_activo = $17, envio_gratis_limite = $18,
          email_admin = $19,
          banco_nombre = $20, banco_titular = $21, banco_cuit = $22, banco_cbu = $23, banco_alias = $24,
          banco_usd_nombre = $25, banco_usd_titular = $26, banco_usd_cuit = $27, banco_usd_cbu = $28, banco_usd_alias = $29,
          correo_activo = $30, correo_cp = $31, correo_customer_id = $32
        WHERE id = 1
        RETURNING *
      `;

      const values = [
        email || '', telefono || '', direccion || '', admin_nombre || 'Admin',
        !!instagram_activo, instagram_url || '', !!facebook_activo, facebook_url || '',
        !!tiktok_activo, tiktok_url || '', !!twitter_activo, twitter_url || '',
        !!banner_activo, banner_texto || '',
        !!descuento_activo, descuento_porcentaje || 0,
        !!envio_gratis_activo, envio_gratis_limite || 0,
        email_admin || '',
        banco_nombre || '', banco_titular || '', banco_cuit || '', banco_cbu || '', banco_alias || '',
        banco_usd_nombre || '', banco_usd_titular || '', banco_usd_cuit || '', banco_usd_cbu || '', banco_usd_alias || '',
        !!correo_activo, correo_cp || '', correo_customer_id || ''
      ];

      const { rows } = await db.query(query, values);
      res.json({ success: true, configuracion: rows[0] });
    } catch (e) {
      console.error('Error actualizando configuracion', e);
      res.status(500).json({ error: 'Error interno' });
    }
  },

  forgotPassword: async (req, res) => {
    try {
      const { email } = req.body;
      const admin = await Admin.getByEmail(email);
      if (!admin) {
        return res.json({ success: true, message: 'Si el correo electrónico existe en el sistema, te enviamos un enlace para restablecer tu contraseña.' });
      }

      const token = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + 3600000); // 1 hora de validez

      await Admin.setResetToken(admin.id, token, expires);

      const resetLink = `${process.env.PUBLIC_URL || 'http://localhost:3000'}/admin/reset-password.html?token=${token}`;

      const htmlMsg = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h3 style="color: #2c3e50;">Recuperación de Contraseña</h3>
            <p>Hola <strong>${admin.nombre || 'Administrador'}</strong>,</p>
            <p>Hiciste una solicitud para restablecer la contraseña de acceso a tu Panel Administrativo. Haz clic en el siguiente enlace para continuar:</p>
            <p style="text-align: center; margin-top: 30px; margin-bottom: 30px;">
                <a href="${resetLink}" style="padding: 12px 25px; background: #e74c3c; color: #fff; text-decoration: none; border-radius: 5px; font-weight: bold;">Restablecer mi Contraseña</a>
            </p>
            <p style="color: #7f8c8d; font-size: 14px;">Si no fuiste tú o no reconoces esto, ignora por completo este mensaje. El enlace de arriba dejará de funcionar automáticamente en 60 minutos por razones de seguridad.</p>
        </div>
      `;

      await emailService.enviarCorreoHtml(email, 'Recuperación de Contraseña - Panel Administrativo', htmlMsg);

      res.json({ success: true, message: 'Si el correo electrónico existe en el sistema, te enviamos un enlace para restablecer tu contraseña.' });
    } catch (e) {
      console.error('Error enviando mail de recuperacion:', e);
      res.status(500).json({ error: 'Error interno al generar token' });
    }
  },

  resetPassword: async (req, res) => {
    try {
      const { token, newPassword } = req.body;
      const admin = await Admin.getByResetToken(token);

      if (!admin) {
        return res.status(400).json({ error: 'Token inválido o expirado' });
      }

      if (new Date() > new Date(admin.reset_token_expires)) {
        return res.status(400).json({ error: 'El enlace ha expirado. Por favor, solicita uno nuevo.' });
      }

      if (!passwordValida(newPassword)) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener entre 10 y 72 caracteres.' });
      }

      const hashedLine = await bcrypt.hash(newPassword, 12);
      await Admin.updatePassword(admin.id, hashedLine);

      res.json({ success: true, message: '¡Tu nueva contraseña fue configurada exitosamente!' });
    } catch (e) {
      console.error('Error reseteando password:', e);
      res.status(500).json({ error: 'Error interno al restablecer contraseña' });
    }
  },

  changePassword: async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const adminId = req.user.id;

      const admin = await Admin.getById(adminId);
      if (!admin) return res.status(404).json({ error: 'La sesión caducó o el Admin no fue encontrado.' });

      const match = await bcrypt.compare(currentPassword, admin.password);
      if (!match) {
        return res.status(400).json({ error: 'La clave actual no es correcta.' });
      }

      if (!passwordValida(newPassword)) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener entre 10 y 72 caracteres.' });
      }

      const hashedLine = await bcrypt.hash(newPassword, 12);
      await Admin.updatePassword(adminId, hashedLine);

      res.json({ success: true, message: 'Contraseña cambiada exitosamente.' });
    } catch (e) {
      console.error('Error cambiando password:', e);
      res.status(500).json({ error: 'Error de servidor cambiando clave.' });
    }
  },

  requestChangeOtp: async (req, res) => {
    try {
      const { currentPassword } = req.body;
      const adminId = req.user.id;

      const admin = await Admin.getById(adminId);
      if (!admin) return res.status(404).json({ error: 'La sesión caducó.' });

      const match = await bcrypt.compare(currentPassword, admin.password);
      if (!match) {
        return res.status(400).json({ error: 'La clave actual ingresada no es correcta.' });
      }

      const otp = crypto.randomInt(100000, 1000000).toString();
      const otpExpires = new Date(Date.now() + 10 * 60 * 1000);
      await Admin.setOtp(adminId, otp, otpExpires);

      const htmlMsg = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h2 style="color: #2C3E50;">Seguridad: Verificación Doble Factor (2FA)</h2>
          <p>Has solicitado cambiar la contraseña de tu tienda online. Para confirmar que efectivamente eres tú, ingresa este PIN de seguridad en tu Panel:</p>
          <div style="background: #f4f6f8; padding: 15px; margin: 25px 0; text-align: center; border-radius: 6px;">
             <h1 style="color: #3498db; letter-spacing: 10px; margin: 0; font-size: 32px;">${otp}</h1>
          </div>
          <p style="color: #7f8c8d; font-size: 13px;">Este código expira en 10 minutos. Si no iniciaste este cambio de clave, cambia tu contraseña cuanto antes.</p>
        </div>
      `;
      await emailService.enviarCorreoHtml(admin.email, 'PIN de Seguridad: Cambio de Contraseña', htmlMsg);

      res.json({ success: true, message: 'Código OTP enviado al correo del administrador.' });
    } catch (e) {
      console.error('Error solicitando OTP:', e);
      res.status(500).json({ error: 'Error del servidor al intentar enviar el código de verificación.' });
    }
  },

  confirmChangeOtp: async (req, res) => {
    try {
      const { otp, newPassword } = req.body;
      const adminId = req.user.id;

      const admin = await Admin.getById(adminId);
      if (!admin) return res.status(404).json({ error: 'Administrador no encontrado.' });

      if (!admin.otp_code || admin.otp_code !== otp) {
        return res.status(400).json({ error: 'El código ingresado es incorrecto.' });
      }

      if (admin.otp_expires && new Date() > new Date(admin.otp_expires)) {
        await Admin.clearOtp(adminId);
        return res.status(400).json({ error: 'El código de seguridad ha expirado. Por favor, solicita uno nuevo.' });
      }

      if (!passwordValida(newPassword)) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener entre 10 y 72 caracteres.' });
      }

      const hashedLine = await bcrypt.hash(newPassword, 12);
      await Admin.updatePassword(adminId, hashedLine);
      await Admin.clearOtp(adminId);

      res.json({ success: true, message: '¡2FA exitoso! Contraseña actualizada.' });
    } catch (e) {
      console.error('Error confirmando OTP:', e);
      res.status(500).json({ error: 'Error interno actualizando la contraseña.' });
    }
  },

  getAllAdmins: async (req, res) => {
    try {
      const admins = await Admin.getAll();
      res.json(admins);
    } catch (e) {
      console.error('Error getAllAdmins:', e);
      res.status(500).json({ error: 'Error obteniendo administradores' });
    }
  },

  createAdmin: async (req, res) => {
    try {
      const { email, password, nombre } = req.body;
      if (!email || !password || !nombre) return res.status(400).json({ error: 'Faltan datos obligatorios' });

      const exists = await Admin.getByEmail(email);
      if (exists) return res.status(400).json({ error: 'El email ya está registrado' });

      if (!passwordValida(password)) {
        return res.status(400).json({ error: 'La contraseña debe tener entre 10 y 72 caracteres.' });
      }

      const hashedPassword = await bcrypt.hash(password, 12);
      const newAdmin = await Admin.create(email, hashedPassword, nombre);
      res.status(201).json(newAdmin);
    } catch (e) {
      console.error('Error createAdmin:', e);
      res.status(500).json({ error: 'Error creando administrador' });
    }
  },

  deleteAdmin: async (req, res) => {
    try {
      const { id } = req.params;
      if (req.user.id == id) {
        return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta.' });
      }
      await Admin.delete(id);
      res.json({ success: true });
    } catch (e) {
      console.error('Error deleteAdmin:', e);
      res.status(500).json({ error: 'Error eliminando administrador' });
    }
  },

  generarEnvio: async (req, res) => {
    try {
      const { id } = req.params;

      const query = `
        SELECT p.*,
               COALESCE(p.nombre_receptor, c.nombre || ' ' || c.apellido) as cliente_nombre,
               c.apellido as cliente_apellido,
               c.email as cliente_email,
               COALESCE(p.telefono_receptor, c.telefono) as cliente_telefono,
               COALESCE(p.direccion_envio, c.direccion) as cliente_direccion,
               COALESCE(p.ciudad_envio, c.ciudad) as cliente_ciudad,
               COALESCE(p.provincia_envio, c.provincia) as cliente_provincia,
               COALESCE(p.cp_envio, c.codigo_postal) as cliente_cp
        FROM pedidos p
        JOIN clientes c ON p.cliente_id = c.id
        WHERE p.id = $1
      `;
      const { rows } = await db.query(query, [id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Pedido no encontrado' });
      const pedido = rows[0];

      const confRes = await db.query('SELECT correo_activo FROM configuracion WHERE id = 1');
      if (!confRes.rows[0]?.correo_activo) {
        return res.status(400).json({ error: 'El servicio de Correo Argentino no está activo' });
      }

      if (pedido.tracking_number || ['preparando_envio', 'enviado', 'entregado'].includes(pedido.estado)) {
        return res.status(400).json({ error: 'El pedido ya tiene un envío generado o en curso' });
      }

      const correoArgentinoService = require('../services/correoArgentino');
      const response = await correoArgentinoService.generarEnvio(pedido);

      if (!response.success) {
        return res.status(500).json({ error: response.error || 'Error al generar el envío en Correo Argentino' });
      }

      // Nunca guardar un ID interno como tracking ficticio: si MiCorreo no devuelve tracking real, queda NULL
      const trackingReal = response.tracking_number || null;
      await db.query(
        "UPDATE pedidos SET tracking_number = $1, estado = 'preparando_envio' WHERE id = $2",
        [trackingReal, id]
      );

      try {
        const pedidoDataForEmail = { ...pedido, tracking_number: trackingReal, estado: 'preparando_envio' };
        if (pedidoDataForEmail.cliente_email) {
          await emailService.enviarCorreoPreparandoEnvio(pedidoDataForEmail.cliente_email, pedidoDataForEmail);
        }
      } catch (emailErr) {
        console.error('Error enviando email automatizado al generar envio:', emailErr);
      }

      res.json({ success: true, imported: true, tracking_number: trackingReal });
    } catch (e) {
      console.error('Error generarEnvio:', e);
      res.status(500).json({ error: 'Fallo interno al intentar generar el envío' });
    }
  },

  getEtiqueta: async (req, res) => {
    try {
      const { id } = req.params;

      const { rows } = await db.query('SELECT tracking_number FROM pedidos WHERE id = $1', [id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Pedido no encontrado' });

      const tracking = rows[0].tracking_number;
      if (!tracking) {
        return res.status(400).json({ error: 'Este pedido no tiene envío generado' });
      }

      const correoArgentinoService = require('../services/correoArgentino');
      const response = await correoArgentinoService.obtenerEtiqueta(tracking);

      if (!response.success) {
        return res.status(500).json({ error: response.error || 'Error obteniendo etiqueta' });
      }

      res.json({ success: true, pdf_url: response.pdf_url });
    } catch (e) {
      console.error('Error getEtiqueta:', e);
      res.status(500).json({ error: 'Fallo interno al intentar obtener la etiqueta' });
    }
  },

  getNovedades: async (req, res) => {
    try {
      const query = `
        SELECT
          COUNT(*)::int AS total_pedidos,
          COALESCE(MAX(id), 0)::int AS max_id,
          COALESCE(SUM(total), 0)::numeric AS suma_total,
          COUNT(*) FILTER (WHERE estado = 'pagado')::int AS pagados,
          COUNT(*) FILTER (WHERE estado = 'pendiente')::int AS pendientes,
          COUNT(*) FILTER (WHERE estado IN ('preparando_envio', 'preparando'))::int AS preparando,
          COUNT(*) FILTER (WHERE estado IN ('preparando_envio', 'preparando'))::int AS preparando_envio,
          COUNT(*) FILTER (WHERE estado = 'enviado')::int AS enviados,
          COUNT(*) FILTER (WHERE estado = 'entregado')::int AS entregados,
          COUNT(*) FILTER (WHERE estado = 'cancelado')::int AS cancelados,
          COALESCE(MD5(STRING_AGG(id::text || ':' || estado, ',' ORDER BY id DESC)), 'empty') AS state_hash
        FROM pedidos;
      `;
      const { rows } = await db.query(query);
      const stats = rows[0] || {
        total_pedidos: 0, max_id: 0, suma_total: 0, pagados: 0, pendientes: 0,
        preparando: 0, preparando_envio: 0, enviados: 0, entregados: 0, cancelados: 0,
        state_hash: 'empty'
      };
      const hash = `${stats.total_pedidos}-${stats.max_id}-${stats.state_hash}`;
      res.json({ success: true, hash, stats });
    } catch (e) {
      console.error('Error obteniendo novedades en admin:', e);
      res.status(500).json({ error: 'Error del servidor al consultar novedades' });
    }
  }
};

module.exports = adminController;
