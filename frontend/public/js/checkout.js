let checkoutConfig = {};

document.addEventListener('DOMContentLoaded', async () => {
    let carrito = JSON.parse(localStorage.getItem('cart')) || [];
    if (carrito.length === 0) {
        window.location.href = '/';
        return;
    }

    try {
        const confRes = await fetch('/api/configuracion');
        if (confRes.ok) checkoutConfig = await confRes.json();
    } catch (err) {
        console.error('Error cargando configuración en checkout:', err);
    }

    renderSummary();
    inicializarGeoRef(); // Iniciar selectores de GeoRef

    document.getElementById('checkout-form').addEventListener('submit', procesarCheckout);

    const isUSD = localStorage.getItem('currency') === 'USD';

    const metodoPagoSelect = document.getElementById('metodo_pago');
    const datosBancariosDiv = document.getElementById('datos-bancarios');

    if (metodoPagoSelect) {
        if (isUSD) {
            metodoPagoSelect.innerHTML = `<option value="transferencia_usd">Transferencia Bancaria (USD)</option>`;
        } else {
            metodoPagoSelect.innerHTML = `
                <option value="mercadopago">Mercado Pago</option>
                <option value="transferencia">Transferencia Bancaria</option>
            `;
        }
    }

    if (metodoPagoSelect && datosBancariosDiv) {
        metodoPagoSelect.addEventListener('change', async (e) => {
            if (e.target.value === 'transferencia' || e.target.value === 'transferencia_usd') {
                datosBancariosDiv.style.display = 'block';
                const conf = checkoutConfig || {};
                if (e.target.value === 'transferencia_usd') {
                    document.getElementById('b_banco').innerText = conf.banco_usd_nombre || '-';
                    document.getElementById('b_titular').innerText = conf.banco_usd_titular || '-';
                    document.getElementById('b_cuit').innerText = conf.banco_usd_cuit || '-';
                    document.getElementById('b_cbu').innerText = conf.banco_usd_cbu || '-';
                    document.getElementById('b_alias').innerText = conf.banco_usd_alias || '-';
                } else {
                    document.getElementById('b_banco').innerText = conf.banco_nombre || '-';
                    document.getElementById('b_titular').innerText = conf.banco_titular || '-';
                    document.getElementById('b_cuit').innerText = conf.banco_cuit || '-';
                    document.getElementById('b_cbu').innerText = conf.banco_cbu || '-';
                    document.getElementById('b_alias').innerText = conf.banco_alias || '-';
                }
            } else {
                datosBancariosDiv.style.display = 'none';
            }
        });

        // Trigger the check once on initialization
        metodoPagoSelect.dispatchEvent(new Event('change'));
    }
});

let subtotalCheckout = 0;
let costoEnvioFinal = 0;

function esProductoFisico(item) {
    return !item || item.tipo_producto !== 'digital';
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderSummary() {
    let carrito = JSON.parse(localStorage.getItem('cart')) || [];
    const container = document.getElementById('checkout-items');
    container.innerHTML = '';
    subtotalCheckout = 0;
    let hayDigital = false;
    let hayFisico = false;
    const isUSD = localStorage.getItem('currency') === 'USD';
    const sign = isUSD ? 'USD $' : '$';
    
    carrito.forEach(item => {
        if (!esProductoFisico(item)) hayDigital = true;
        else hayFisico = true;
        
        let price = isUSD && parseFloat(item.precio_usd) > 0 ? parseFloat(item.precio_usd) : parseFloat(item.precio);
        subtotalCheckout += price * item.cantidad;
        container.innerHTML += `
            <div class="summary-item">
                <span>${item.cantidad}x ${escapeHtml(item.nombre)}</span>
                <span>${sign}${(price * item.cantidad).toFixed(2)}</span>
            </div>
        `;
    });
    
    document.getElementById('resumen-subtotal').innerText = `${sign}${subtotalCheckout.toFixed(2)}`;
    
    const seccionEnvio = document.getElementById('seccion-envio');
    const btnCalcWrap = document.getElementById('btn-calcular-envio-wrap');
    const opcionesContainer = document.getElementById('opciones-envio-container');
    const notaResumen = document.getElementById('resumen-envio-nota');
    const correoHabilitado = Boolean(checkoutConfig && checkoutConfig.correo_activo) && !isUSD;

    if (seccionEnvio) {
        if (!hayFisico && hayDigital) {
            seccionEnvio.style.display = 'none';
            document.getElementById('direccion').removeAttribute('required');
            document.getElementById('provincia').removeAttribute('required');
            document.getElementById('partido').removeAttribute('required');
            document.getElementById('ciudad').removeAttribute('required');
            document.getElementById('codigo_postal').removeAttribute('required');
            if (notaResumen) notaResumen.style.display = 'none';
            seleccionarOpcionEnvio(0, 'Entrega Digital', 'Digital');
        } else {
            seccionEnvio.style.display = 'block';
            document.getElementById('direccion').setAttribute('required', 'true');
            document.getElementById('provincia').setAttribute('required', 'true');
            document.getElementById('partido').setAttribute('required', 'true');
            document.getElementById('ciudad').setAttribute('required', 'true');
            document.getElementById('codigo_postal').setAttribute('required', 'true');

            if (btnCalcWrap) {
                btnCalcWrap.style.display = correoHabilitado ? 'block' : 'none';
            }
            if (!correoHabilitado && opcionesContainer) {
                opcionesContainer.style.display = 'none';
            }
            if (notaResumen) {
                notaResumen.style.display = 'block';
                notaResumen.innerText = correoHabilitado
                    ? 'Ingresá tu Código Postal y hacé clic en "Calcular Envío" para cotizar con Correo Argentino.'
                    : 'El envío se coordina directamente con el vendedor ($0 en este paso).';
            }
            seleccionarOpcionEnvio(0, correoHabilitado ? 'Correo Argentino' : 'A convenir con el vendedor', correoHabilitado ? '' : 'A_CONVENIR');
        }
        
        let avisoEnvio = document.getElementById('aviso-envio-dinamico');
        if (!avisoEnvio) {
            avisoEnvio = document.createElement('div');
            avisoEnvio.id = 'aviso-envio-dinamico';
            avisoEnvio.style.marginTop = '15px';
            avisoEnvio.style.fontSize = '14px';
            avisoEnvio.style.color = '#e67e22';
            avisoEnvio.style.fontWeight = 'bold';
            seccionEnvio.parentNode.insertBefore(avisoEnvio, seccionEnvio.nextSibling);
        }
        
        let mensajes = [];
        if (hayDigital) {
            mensajes.push('📧 <b>Producto Digital:</b> Una vez confirmado el pago, recibirás automáticamente un correo con el acceso a tu material.');
        }
        if (hayFisico && !correoHabilitado) {
            mensajes.push('⚠️ <b>Producto Físico:</b> El envío se coordina directamente con el vendedor posterior a la compra.');
        }
        
        avisoEnvio.innerHTML = mensajes.join('<br><br>');
        avisoEnvio.style.display = mensajes.length > 0 ? 'block' : 'none';
    }
}

async function calcularEnvio() {
    const isUSD = localStorage.getItem('currency') === 'USD';
    if (!checkoutConfig || !checkoutConfig.correo_activo || isUSD) return;

    const cp = document.getElementById('codigo_postal').value;
    const opcionesContainer = document.getElementById('opciones-envio-container');
    const opcionesLista = document.getElementById('opciones-envio-lista');
    
    if (!cp || cp.length < 4) return;
    
    const sign = isUSD ? 'USD $' : '$';

    try {
        const carrito = JSON.parse(localStorage.getItem('cart')) || [];
        
        opcionesContainer.style.display = 'block';
        opcionesLista.innerHTML = '<p><i class="fas fa-spinner fa-spin"></i> Calculando envíos...</p>';
        
        const res = await fetch('/api/envios/cotizar', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ codigo_postal: cp, carrito })
        });
        
        const data = await res.json();
        
        if (data.isDigital) {
            opcionesLista.innerHTML = '<p style="color:#27ae60;"><i class="fas fa-check-circle"></i> Envío Digital Gratuito</p>';
            seleccionarOpcionEnvio(0, 'Envío Digital', 'Digital');
            return;
        }

        if (data.success && Array.isArray(data.opciones)) {
            opcionesLista.innerHTML = '';
            data.opciones.forEach((opcion, index) => {
                const costoNum = Number(opcion.costo) || 0;
                const card = document.createElement('div');
                card.style.cssText = 'padding: 10px; border: 1px solid #ddd; border-radius: 4px; margin-bottom: 8px; cursor: pointer;';

                const label = document.createElement('label');
                label.style.cssText = 'display:flex; align-items:center; cursor:pointer; margin:0;';

                const radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = 'opcion_envio';
                radio.id = `envio_${index}`;
                radio.value = String(costoNum);
                radio.checked = index === 0;
                radio.style.marginRight = '10px';
                radio.addEventListener('change', () => {
                    seleccionarOpcionEnvio(costoNum, opcion.nombre, opcion.id);
                });

                const infoDiv = document.createElement('div');
                infoDiv.style.flex = '1';

                const nombreStrong = document.createElement('strong');
                nombreStrong.style.display = 'block';
                nombreStrong.textContent = opcion.nombre || 'Envío';

                const tiempoSpan = document.createElement('span');
                tiempoSpan.style.cssText = 'font-size:12px; color:#7f8c8d;';
                tiempoSpan.textContent = opcion.tiempo_entrega || '';

                infoDiv.appendChild(nombreStrong);
                infoDiv.appendChild(tiempoSpan);

                const precioStrong = document.createElement('strong');
                precioStrong.style.color = '#2c3e50';
                precioStrong.textContent = `${sign}${costoNum.toFixed(2)}`;

                label.appendChild(radio);
                label.appendChild(infoDiv);
                label.appendChild(precioStrong);
                card.appendChild(label);

                card.addEventListener('click', (ev) => {
                    if (ev.target !== radio) {
                        radio.checked = true;
                        seleccionarOpcionEnvio(costoNum, opcion.nombre, opcion.id);
                    }
                });

                opcionesLista.appendChild(card);
            });
            
            // Auto select the first one
            if (data.opciones.length > 0) {
                seleccionarOpcionEnvio(Number(data.opciones[0].costo) || 0, data.opciones[0].nombre, data.opciones[0].id);
            }
        } else {
            // Mostrar fallback limpio (A convenir con el vendedor)
            console.warn("Cotización no disponible:", data.error || data.message || 'Servicio desactivado');
            opcionesLista.innerHTML = '';
            const fallbackBox = document.createElement('div');
            fallbackBox.style.cssText = 'padding: 12px; border: 1px solid #f0c36d; border-radius: 6px; background:#fff8e1; color:#795548;';

            const fallbackTitle = document.createElement('p');
            fallbackTitle.style.cssText = 'margin:0 0 8px 0; font-weight:600;';
            fallbackTitle.innerHTML = '<i class="fas fa-info-circle"></i> Envío a convenir con el vendedor';

            const fallbackLabel = document.createElement('label');
            fallbackLabel.style.cssText = 'display:flex; align-items:center; cursor:pointer; margin:0; font-size:14px;';

            const fallbackRadio = document.createElement('input');
            fallbackRadio.type = 'radio';
            fallbackRadio.name = 'opcion_envio';
            fallbackRadio.id = 'envio_convenir';
            fallbackRadio.value = '0';
            fallbackRadio.checked = true;
            fallbackRadio.addEventListener('change', () => {
                seleccionarOpcionEnvio(0, 'A convenir con el vendedor', 'A_CONVENIR');
            });

            const fallbackText = document.createElement('span');
            fallbackText.style.marginLeft = '8px';
            fallbackText.textContent = 'El costo del envío se coordinará directamente luego de la compra ($0 en este paso).';

            fallbackLabel.appendChild(fallbackRadio);
            fallbackLabel.appendChild(fallbackText);
            fallbackBox.appendChild(fallbackTitle);
            fallbackBox.appendChild(fallbackLabel);
            opcionesLista.appendChild(fallbackBox);

            seleccionarOpcionEnvio(0, 'A convenir con el vendedor', 'A_CONVENIR');
            return;
        }
    } catch (e) {
        console.error('Error:', e);
        opcionesLista.innerHTML = '<p style="color:#e74c3c;">Ocurrió un error al cotizar. Por favor, reintente en unos minutos o continúe y acordaremos el envío.</p>';
        seleccionarOpcionEnvio(0, 'A convenir con vendedor', 'A_CONVENIR');
    }
}

// Global para la orden
let envioSeleccionado = { costo: 0, nombre: '', id: '' };

function seleccionarOpcionEnvio(costo, nombre, id) {
    costoEnvioFinal = parseFloat(costo) || 0;
    envioSeleccionado = { costo, nombre, id };
    
    const isUSD = localStorage.getItem('currency') === 'USD';
    const sign = isUSD ? 'USD $' : '$';

    const total = subtotalCheckout + costoEnvioFinal;
    const resumenTotalEl = document.getElementById('resumen-total');
    if (resumenTotalEl) {
        resumenTotalEl.innerText = `${sign}${total.toFixed(2)}`;
    }
}

async function procesarCheckout(e) {
    e.preventDefault();
    const carrito = JSON.parse(localStorage.getItem('cart')) || [];
    
    const hayFisico = carrito.some(esProductoFisico);
    const hayDigital = carrito.some(item => !esProductoFisico(item));
    
    const cliente = {
        nombre: document.getElementById('nombre').value,
        apellido: document.getElementById('apellido').value,
        email: document.getElementById('email').value,
        telefono: document.getElementById('telefono').value,
        genero: document.getElementById('genero').value,
        direccion: (!hayFisico && hayDigital) ? 'Envío Digital' : document.getElementById('direccion').value,
        // Combinamos Partido y Ciudad de forma transparente para el Backend
        ciudad: (!hayFisico && hayDigital) ? 'Digital' : (document.getElementById('partido').value + ' - ' + document.getElementById('ciudad').value),
        provincia: (!hayFisico && hayDigital) ? 'Digital' : document.getElementById('provincia').value,
        codigo_postal: (!hayFisico && hayDigital) ? '0000' : document.getElementById('codigo_postal').value
    };

    const metodo_pago = document.getElementById('metodo_pago').value;
    
    // Enviar la opción seleccionada al backend
    const metodo_envio = (envioSeleccionado.id && envioSeleccionado.id !== 'A_CONVENIR' && envioSeleccionado.id !== 'Digital') 
                          ? `correo_${envioSeleccionado.id}` 
                          : (envioSeleccionado.id === 'Digital' ? 'digital' : 'a_convenir');
    
    const payload = {
        cliente,
        carrito,
        metodo_pago,
        metodo_envio,
        costo_envio: costoEnvioFinal // Mandamos el costo calculado para que lo sumen en el ticket
    };

    try {
        const btn = document.querySelector('button[type="submit"]');
        btn.innerText = "Procesando...";
        btn.disabled = true;

        const response = await fetch('/api/pedidos/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (response.ok) {
            // Vaciar carrito
            localStorage.removeItem('cart');
            
            if (metodo_pago === 'mercadopago' && data.mpUrl) {
                // Redirigir a MercadoPago
                window.location.href = data.mpUrl;
            } else {
                alert(`¡Pedido #${data.pedido.id} confirmado con éxito! Nos comunicaremos vía email.`);
                window.location.href = '/';
            }
        } else {
            alert('Error al procesar el pedido: ' + data.error);
            btn.innerText = "Confirmar Pedido";
            btn.disabled = false;
        }

    } catch (error) {
        console.error(error);
        alert('Ocurrió un error inesperado de red.');
        document.querySelector('button[type="submit"]').disabled = false;
    }
}

// --- Integración API GeoRef / Argentina ---
async function inicializarGeoRef() {
    const provSelect = document.getElementById('provincia');
    const partidoSelect = document.getElementById('partido');
    const ciudadSelect = document.getElementById('ciudad');
    if(!provSelect || !partidoSelect || !ciudadSelect) return;

    try {
        const provRes = await fetch('https://apis.datos.gob.ar/georef/api/provincias?campos=id,nombre&max=100');
        const provData = await provRes.json();
        
        provData.provincias.sort((a,b) => a.nombre.localeCompare(b.nombre));
        provSelect.innerHTML = '<option value="">Seleccione Provincia...</option>';
        provData.provincias.forEach(p => provSelect.innerHTML += `<option value="${p.nombre}" data-id="${p.id}">${p.nombre}</option>`);

        provSelect.addEventListener('change', async () => {
            const provId = provSelect.options[provSelect.selectedIndex].getAttribute('data-id');
            partidoSelect.innerHTML = '<option value="">Cargando...</option>';
            partidoSelect.disabled = true;
            ciudadSelect.innerHTML = '<option value="">Elija Partido...</option>';
            ciudadSelect.disabled = true;
            
            if (!provId) {
                partidoSelect.innerHTML = '<option value="">Elija Provincia...</option>';
                return;
            }

            try {
                // Departamentos abarca a "Partidos" en Buenos Aires y "Departamentos" en el resto de Argentina
                const deptoRes = await fetch(`https://apis.datos.gob.ar/georef/api/departamentos?provincia=${provId}&campos=id,nombre&max=500`);
                const deptoData = await deptoRes.json();
                deptoData.departamentos.sort((a,b) => a.nombre.localeCompare(b.nombre));
                
                partidoSelect.innerHTML = '<option value="">Seleccione Partido/Depto...</option>';
                deptoData.departamentos.forEach(d => partidoSelect.innerHTML += `<option value="${d.nombre}" data-id="${d.id}">${d.nombre}</option>`);
                partidoSelect.disabled = false;
            } catch (err) {
                console.error("Error cargando partidos", err);
                partidoSelect.innerHTML = '<option value="">Error de conexión</option>';
            }
        });

        partidoSelect.addEventListener('change', async () => {
             const deptoId = partidoSelect.options[partidoSelect.selectedIndex].getAttribute('data-id');
             ciudadSelect.innerHTML = '<option value="">Cargando...</option>';
             ciudadSelect.disabled = true;
             
             if (!deptoId) {
                 ciudadSelect.innerHTML = '<option value="">Elija Partido...</option>';
                 return;
             }
             
             try {
                 const locRes = await fetch(`https://apis.datos.gob.ar/georef/api/localidades?departamento=${deptoId}&campos=id,nombre&max=1000`);
                 const locData = await locRes.json();
                 
                 locData.localidades.sort((a,b) => a.nombre.localeCompare(b.nombre));
                 
                 ciudadSelect.innerHTML = '<option value="">Seleccione Localidad...</option>';
                 // Usamos un Set para evitar las localidades con mismo nombre pero distinto ID (barrios/parajes integrados)
                 const localidadesUnicas = [...new Set(locData.localidades.map(l => l.nombre))];
                 localidadesUnicas.forEach(l => ciudadSelect.innerHTML += `<option value="${l}">${l}</option>`);
                 ciudadSelect.disabled = false;
             } catch (err) {
                 console.error("Error cargando localidades", err);
                 ciudadSelect.innerHTML = '<option value="">Error de conexión</option>';
             }
        });

    } catch(err) {
        console.error("Error cargando provincias", err);
        provSelect.innerHTML = '<option value="">Error de conexión</option>';
    }
}
