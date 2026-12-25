const API_URL = '/api';
let productos = [];
let carrito = JSON.parse(localStorage.getItem('cart')) || [];
let globalConfig = null;
let userCurrency = localStorage.getItem('currency') || null;

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return null;
}

async function detectCurrency() {
    if (userCurrency) return;
    try {
        const res = await fetch('https://get.geojs.io/v1/ip/country.json');
        const data = await res.json();
        if (data && data.country) {
            userCurrency = data.country === 'AR' ? 'ARS' : 'USD';
            localStorage.setItem('currency', userCurrency);
            if (productos && productos.length > 0) renderProductos(productos);
        }
    } catch (e) {
        console.warn('Error detectando país:', e);
        userCurrency = 'ARS';
        localStorage.setItem('currency', 'ARS');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    detectCurrency();
    fetchConfigWeb();
    checkMercadoPagoReturn();
    fetchProductos();
    fetchCategoriasPublic();
    loadCategoriasMenu();
    updateCartUI();
    initCarousel();

    const buscador = document.getElementById('buscador');
    if(buscador) buscador.addEventListener('input', filtrarProductos);
    const navBuscador = document.getElementById('nav-buscador');
    if(navBuscador) {
        navBuscador.addEventListener('input', filtrarProductos);
        navBuscador.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') scrollToProductos();
        });
    }
    const categoriaFiltro = document.getElementById('categoria-filtro');
    if(categoriaFiltro) categoriaFiltro.addEventListener('change', filtrarProductos);

    // Formulario de Contacto
    const formContacto = document.getElementById('form-contacto');
    if (formContacto) {
        formContacto.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = formContacto.querySelector('button[type="submit"]');
            btn.innerText = "Enviando...";
            btn.disabled = true;
            try {
                const payload = {
                    nombre: document.getElementById('contacto-nombre').value,
                    email: document.getElementById('contacto-email').value,
                    asunto: document.getElementById('contacto-asunto').value,
                    mensaje: document.getElementById('contacto-mensaje').value
                };
                const res = await fetch(`${API_URL}/contacto`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                
                const data = await res.json();
                if (res.ok) {
                    alert(data.message || "Mensaje enviado exitosamente.");
                    formContacto.reset();
                } else {
                    alert(data.error || "Ocurrió un error al enviar el mensaje.");
                }
            } catch (error) {
                console.error('Error enviando contacto:', error);
                alert("Error de red. Intenta nuevamente.");
            }
            btn.innerText = "Enviar Mensaje";
            btn.disabled = false;
        });
    }
});

async function checkMercadoPagoReturn() {
    const urlParams = new URLSearchParams(window.location.search);
    const pago = urlParams.get('pago');
    const pedidoId = urlParams.get('pedido') || urlParams.get('external_reference');
    const status = urlParams.get('status');

    if (pago === 'exitoso' || status === 'success' || status === 'approved') {
        const refTxt = pedidoId ? ` (Pedido #${pedidoId})` : '';
        alert(`¡Gracias por tu compra!${refTxt} Estamos procesando la acreditación de tu pago. Recibirás un correo electrónico en cuanto se confirme.`);
        carrito = [];
        saveCart();
        window.history.replaceState({}, document.title, "/");
    } else if (pago === 'pendiente' || status === 'pending') {
        alert("Tu pago está pendiente de aprobación. Te notificaremos por correo cuando se acredite.");
        window.history.replaceState({}, document.title, "/");
    } else if (pago === 'fallido' || pago === 'error' || status === 'failure') {
        alert("El pago no pudo completarse. Podés intentar nuevamente desde tu carrito.");
        window.history.replaceState({}, document.title, "/");
    }
}

// Botón de Arrepentimiento (Resolución 424/2020)
window.irABotonArrepentimiento = function(e) {
    if (e) e.preventDefault();
    const contactoSec = document.getElementById('contacto');
    const asuntoInput = document.getElementById('contacto-asunto');
    const mensajeInput = document.getElementById('contacto-mensaje');
    if (contactoSec) {
        if (asuntoInput) asuntoInput.value = 'Solicitud de Arrepentimiento de Compra';
        if (mensajeInput && !mensajeInput.value.trim()) {
            mensajeInput.value = 'Hola, deseo ejercer mi derecho de arrepentimiento sobre el pedido Nº: ';
        }
        contactoSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (mensajeInput) mensajeInput.focus();
    } else {
        window.location.href = '/#contacto';
    }
};

// Mobile Menu
function toggleMenu() {
    document.querySelector('.nav-links').classList.toggle('active');
}

// Obtener productos de la API
async function fetchProductos() {
    try {
        const response = await fetch(`${API_URL}/productos`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Server Error');
        productos = Array.isArray(data) ? data : [];
        renderProductos(productos);
        actualizarSchemaProductos(productos);
        validarCarrito(productos); // Silenciosamente corrige precios viejos
    } catch (error) {
        console.error('Error cargando productos:', error);
        const gridEl = document.getElementById('productos-dinamicos-container') || document.getElementById('grid-productos');
        if (gridEl) gridEl.innerHTML = `<p style="color:red">Error al cargar productos: ${escapeHtml(error.message)}</p>`;
    }
}

function actualizarSchemaProductos(lista) {
    if (!Array.isArray(lista) || lista.length === 0) return;
    let script = document.getElementById('schema-productos-jsonld');
    if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        script.id = 'schema-productos-jsonld';
        document.head.appendChild(script);
    }
    const items = lista.slice(0, 20).map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        item: {
            '@type': 'Product',
            name: p.nombre,
            image: p.imagen_1 || undefined,
            offers: {
                '@type': 'Offer',
                priceCurrency: 'ARS',
                price: Number(p.precio) || 0,
                availability: (p.tipo_producto === 'digital' || Number(p.stock) > 0)
                    ? 'https://schema.org/InStock'
                    : 'https://schema.org/OutOfStock'
            }
        }
    }));
    script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: items
    });
}

// Obtener categorías dinámicas de la API
async function fetchCategoriasPublic() {
    try {
        const response = await fetch(`${API_URL}/categorias`);
        const categorias = await response.json();
        
        const select = document.getElementById('categoria-filtro');
        if (!select) return;
        
        // Mantener "Todas las categorías"
        select.innerHTML = '<option value="">Todas las categorías</option>';
        
        categorias.forEach(cat => {
            const opt = document.createElement('option');
            opt.value = cat.nombre;
            opt.innerText = cat.nombre;
            select.appendChild(opt);
        });
    } catch (error) {
        console.error('Error cargando categorias:', error);
    }
}

// Nueva función de Auto-Actualización de Precios del Carrito
function validarCarrito(productosDB) {
    let hayCambios = false;
    carrito.forEach(cartItem => {
        const prodOficial = productosDB.find(p => p.id === cartItem.id);
        if (!prodOficial || Number(prodOficial.stock) < cartItem.cantidad) {
            cartItem.invalido = true;
            cartItem.invalidoMsg = 'Agotado / Sin Stock';
            hayCambios = true;
        } else if (cartItem.precio !== Number(prodOficial.precio)) {
            cartItem.invalido = true;
            cartItem.invalidoMsg = `El precio cambió (ahora $${prodOficial.precio})`;
            hayCambios = true;
        } else {
            if (cartItem.invalido) hayCambios = true;
            cartItem.invalido = false;
            cartItem.invalidoMsg = '';
        }
    });
    if (hayCambios) {
        saveCart();
        updateCartUI(); // Relenderiza mostrar grises y bloqueos
    }
}

let currentPageDigital = 1;
let currentPageFisico = 1;
const itemsPerPageMain = 12;

// Renderizar en el DOM
function renderProductos(arrayProductos) {
    const container = document.getElementById('productos-dinamicos-container');
    if (!container) return;
    container.innerHTML = '';
    
    if (arrayProductos.length === 0) {
        container.innerHTML = '<p style="text-align:center; width: 100%;">No se encontraron productos.</p>';
        return;
    }

    const digitales = arrayProductos.filter(p => p.tipo_producto === 'digital');
    const fisicos = arrayProductos.filter(p => p.tipo_producto !== 'digital');

    if (digitales.length > 0) {
        renderSeccionProductos(container, 'Productos Digitales', digitales, currentPageDigital, (newPage) => {
            currentPageDigital = newPage;
            renderProductos(arrayProductos);
        });
    }

    if (fisicos.length > 0) {
        renderSeccionProductos(container, 'Productos Físicos', fisicos, currentPageFisico, (newPage) => {
            currentPageFisico = newPage;
            renderProductos(arrayProductos);
        });
    }
}

function renderSeccionProductos(parentContainer, titulo, productos, currentPage, setPageCallback) {
    // 1. Título de sección
    const title = document.createElement('h3');
    title.className = 'section-dynamic-title';
    title.innerText = titulo;
    parentContainer.appendChild(title);

    // 2. Grilla
    const grid = document.createElement('div');
    grid.className = 'grid-productos';
    
    const totalPages = Math.ceil(productos.length / itemsPerPageMain);
    if(currentPage > totalPages) currentPage = totalPages;
    if(currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * itemsPerPageMain;
    const paginatedItems = productos.slice(start, start + itemsPerPageMain);

    paginatedItems.forEach(prod => {
        const img = prod.imagen_1 || 'https://via.placeholder.com/400';
        const card = document.createElement('article');
        card.className = 'producto-card';
        const safeName = escapeHtml(prod.nombre);
        const sinStock = prod.tipo_producto !== 'digital' && Number(prod.stock) <= 0;
        const hasDiscount = globalConfig && globalConfig.descuento_activo && Number(globalConfig.descuento_porcentaje) > 0;
        const discountBadge = hasDiscount
            ? `<span class="badge-discount">-${Math.round(Number(globalConfig.descuento_porcentaje))}% OFF</span>`
            : '';

        card.innerHTML = `
            <a href="/producto.html?id=${Number(prod.id) || 0}" class="producto-card-link">
                <div class="producto-img-container">
                    ${discountBadge}
                    <img src="${escapeHtml(img)}" alt="${safeName}" loading="lazy">
                </div>
                <div class="producto-info">
                    <h3>${safeName}</h3>
                    ${renderPriceHTML(prod)}
                </div>
            </a>
            <div class="producto-card-actions">
                <button type="button" class="btn btn-secondary btn-add" ${sinStock ? 'disabled' : ''}>
                    ${sinStock ? 'Sin stock' : 'Agregar al carrito'}
                </button>
            </div>
        `;
        const addBtn = card.querySelector('.btn-add');
        if (addBtn && !sinStock) {
            addBtn.addEventListener('click', () => {
                agregarAlCarrito(
                    prod.id,
                    prod.nombre,
                    Number(prod.precio) || 0,
                    parseFloat(prod.precio_usd) || 0,
                    img,
                    prod.tipo_producto || 'fisico'
                );
            });
        }
        grid.appendChild(card);
    });
    parentContainer.appendChild(grid);

    // 3. Paginación
    if (totalPages > 1) {
        const pagContainer = document.createElement('div');
        pagContainer.className = 'pagination';
        pagContainer.style.justifyContent = 'center';
        pagContainer.style.marginTop = '20px';
        pagContainer.style.marginBottom = '50px';

        const scrollToSection = () => {
            title.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };

        const btnPrev = document.createElement('button');
        btnPrev.innerText = '< Anterior';
        btnPrev.className = 'btn-pag ' + (currentPage === 1 ? 'disabled' : '');
        if(currentPage > 1) {
            btnPrev.onclick = () => { setPageCallback(currentPage - 1); scrollToSection(); };
        }
        pagContainer.appendChild(btnPrev);

        for(let i=1; i<=totalPages; i++) {
            const btn = document.createElement('button');
            btn.innerText = i;
            btn.className = 'btn-pag ' + (i === currentPage ? 'active' : '');
            if(i !== currentPage) {
                btn.onclick = () => { setPageCallback(i); scrollToSection(); };
            }
            pagContainer.appendChild(btn);
        }

        const btnNext = document.createElement('button');
        btnNext.innerText = 'Siguiente >';
        btnNext.className = 'btn-pag ' + (currentPage === totalPages ? 'disabled' : '');
        if(currentPage < totalPages) {
            btnNext.onclick = () => { setPageCallback(currentPage + 1); scrollToSection(); };
        }
        pagContainer.appendChild(btnNext);
        parentContainer.appendChild(pagContainer);
    } else {
        const spacer = document.createElement('div');
        spacer.style.marginBottom = '40px';
        parentContainer.appendChild(spacer);
    }
}

function filtrarProductos() {
    const nv = document.getElementById('nav-buscador');
    const texto = (nv ? nv.value.toLowerCase() : '') || (document.getElementById('buscador') ? document.getElementById('buscador').value.toLowerCase() : '');
    const catFiltro = expForFilt.cat;
    const subFiltro = expForFilt.sub;

    const filtrados = productos.filter(p => {
        const matchTexto = p.nombre.toLowerCase().includes(texto);
        const matchCategoria = !catFiltro || p.categoria === catFiltro;
        const matchSubcategoria = !subFiltro || p.subcategoria === subFiltro;
        return matchTexto && matchCategoria && matchSubcategoria;
    });

    currentPageDigital = 1;
    currentPageFisico = 1;
    renderProductos(filtrados);
}

// --- Carrito Logic (accesible: Escape + trampa de foco + devolución de foco) ---
let lastFocusedBeforeCart = null;

function toggleCart(forceState) {
    const sideCart = document.getElementById('side-cart');
    const overlay = document.getElementById('overlay');
    if (!sideCart || !overlay) return;

    const willOpen = typeof forceState === 'boolean'
        ? forceState
        : !sideCart.classList.contains('open');

    if (willOpen) {
        lastFocusedBeforeCart = document.activeElement;
        sideCart.classList.add('open');
        overlay.classList.add('open');
        sideCart.setAttribute('aria-hidden', 'false');
        const closeBtn = sideCart.querySelector('.close-cart');
        if (closeBtn) closeBtn.focus();
    } else {
        sideCart.classList.remove('open');
        overlay.classList.remove('open');
        sideCart.setAttribute('aria-hidden', 'true');
        if (lastFocusedBeforeCart && typeof lastFocusedBeforeCart.focus === 'function') {
            lastFocusedBeforeCart.focus();
        }
    }
}

document.addEventListener('keydown', (e) => {
    const sideCart = document.getElementById('side-cart');
    if (!sideCart || !sideCart.classList.contains('open')) return;

    if (e.key === 'Escape') {
        e.preventDefault();
        toggleCart(false);
        return;
    }

    if (e.key === 'Tab') {
        const focusables = sideCart.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }
});

function agregarAlCarrito(id, nombre, precio, precio_usd, img, tipo_producto) {
    const itemExistente = carrito.find(item => item.id === id);
    if (itemExistente) {
        itemExistente.cantidad++;
    } else {
        carrito.push({ id, nombre, precio, precio_usd, img, tipo_producto, cantidad: 1 });
    }
    saveCart();
    toggleCart(); // Abre el carrito al añadir
}

function removeFromCart(id) {
    carrito = carrito.filter(item => item.id !== id);
    saveCart();
}

function updateQuantity(id, change) {
    const item = carrito.find(item => item.id === id);
    if (item) {
        item.cantidad += change;
        if (item.cantidad <= 0) {
            removeFromCart(id);
        } else {
            saveCart();
        }
    }
}

function saveCart() {
    localStorage.setItem('cart', JSON.stringify(carrito));
    updateCartUI();
}

function updateCartUI() {
    const cartCount = document.getElementById('cart-count');
    const cartItems = document.getElementById('cart-items');
    const cartSubtotal = document.getElementById('cart-subtotal');
    
    cartItems.innerHTML = '';
    let totalItems = 0;
    let subtotal = 0;
    let hayInvalidos = false;

    carrito.forEach(item => {
        const isUSD = userCurrency === 'USD';
        const itemPrecioARS = parseFloat(item.precio) || 0;
        const itemPrecioUSD = parseFloat(item.precio_usd) || 0;
        
        let precioBase = isUSD && itemPrecioUSD > 0 ? itemPrecioUSD : itemPrecioARS;
        let sign = isUSD && itemPrecioUSD > 0 ? 'USD $' : '$';
        
        let precioItem = precioBase;
        let precioOriginalHtml = '';
        
        if (item.invalido) {
            hayInvalidos = true;
        } else {
            if (globalConfig && globalConfig.descuento_activo) {
                const desc = globalConfig.descuento_porcentaje;
                precioItem = precioItem * (1 - desc / 100);
                precioOriginalHtml = `<del style="color:#999; font-size:12px; margin-right:5px;">${sign}${precioBase.toFixed(2)}</del>`;
            }
            totalItems += item.cantidad;
            subtotal += precioItem * item.cantidad;
        }

        const overlayStyle = item.invalido ? 'opacity: 0.5; background: #fdfdfd;' : '';
        const dangerMsg = item.invalidoMsg ? `<span style="color:red; font-size:12px; font-weight:bold;">⚠️ ${escapeHtml(item.invalidoMsg)}</span><br>` : '';
        const safeItemName = escapeHtml(item.nombre);
        const safeItemImg = escapeHtml(item.img || '/img/logo.png');

        cartItems.innerHTML += `
            <div class="cart-item" style="${overlayStyle}">
                <img src="${safeItemImg}" alt="${safeItemName}" class="cart-item-img" loading="lazy">
                <div class="cart-item-info">
                    <h4>${safeItemName}</h4>
                    <p>${precioOriginalHtml} <span style="color:#e74c3c; font-weight:bold;">${sign}${precioItem.toFixed(2)}</span></p>
                    ${dangerMsg}
                    <div class="cart-item-qty">
                        <button onclick="updateQuantity(${Number(item.id) || 0}, -1)" ${item.invalido ? 'disabled' : ''}>-</button>
                        <span>${Number(item.cantidad) || 0}</span>
                        <button onclick="updateQuantity(${Number(item.id) || 0}, 1)" ${item.invalido ? 'disabled' : ''}>+</button>
                    </div>
                    <button class="remove-item" onclick="removeFromCart(${Number(item.id) || 0})">Eliminar</button>
                </div>
            </div>
        `;
    });

    cartCount.innerText = totalItems;
    const isUSD = userCurrency === 'USD';
    const sign = isUSD ? 'USD $' : '$';
    
    // Evaluar envío gratis
    let avisoEnvio = '';
    if (globalConfig && globalConfig.envio_gratis_activo && subtotal > 0 && !isUSD) {
        if (subtotal >= globalConfig.envio_gratis_limite) {
            avisoEnvio = `<div style="color:#27ae60; font-weight:bold; font-size:14px; margin-top:5px;"><i class="fas fa-truck"></i> ¡Tenes Envío Gratis activado!</div>`;
        } else {
            const falta = (globalConfig.envio_gratis_limite - subtotal).toFixed(2);
            avisoEnvio = `<div style="color:#f39c12; font-size:13px; margin-top:5px;">Te faltan $${falta} para envío gratis.</div>`;
        }
    }

    cartSubtotal.innerText = `${sign}${subtotal.toFixed(2)}`;
    
    // Contenedor de aviso
    let contAviso = document.getElementById('cart-aviso-envio');
    if (!contAviso) {
        contAviso = document.createElement('div');
        contAviso.id = 'cart-aviso-envio';
        cartSubtotal.parentElement.parentElement.insertBefore(contAviso, cartSubtotal.parentElement.nextSibling);
    }
    contAviso.innerHTML = avisoEnvio;

    // Bloquear Botón de Checkout Frontend si hay inválidos
    const checkoutBtn = document.querySelector('.cart-footer .btn-block');
    if (checkoutBtn) {
        if (hayInvalidos) {
            checkoutBtn.style.opacity = '0.5';
            checkoutBtn.onclick = () => alert("Por favor elimine los productos desactualizados o sin stock de su carrito para poder continuar.");
        } else {
            checkoutBtn.style.opacity = '1';
            checkoutBtn.onclick = goToCheckout;
        }
    }
}

function goToCheckout() {
    if (carrito.length === 0) {
        alert("El carrito está vacío.");
        return;
    }
    window.location.href = '/checkout.html';
}

// Funciones de Contacto consolidadas. (Función duplicada antigua borrada para evitar race-conditions)

// --- Carousel Logic ---
let carouselInterval;
let currentSlideIdx = 0;

function initCarousel() {
    const slides = document.querySelectorAll('.carousel-slide');
    if (slides.length === 0) return;
    
    currentSlideIdx = 0;
    startCarousel();
}

function startCarousel() {
    clearInterval(carouselInterval);
    carouselInterval = setInterval(() => {
        changeSlide(currentSlideIdx + 1);
    }, 5000);
}

window.changeSlide = function(newIdx) {
    const slides = document.querySelectorAll('.carousel-slide');
    if (slides.length === 0) return;
    
    slides[currentSlideIdx].classList.remove('active');
    
    currentSlideIdx = newIdx;
    if (currentSlideIdx >= slides.length) currentSlideIdx = 0;
    if (currentSlideIdx < 0) currentSlideIdx = slides.length - 1;
    
    slides[currentSlideIdx].classList.add('active');
    startCarousel();
};

window.prevSlide = function() { window.changeSlide(currentSlideIdx - 1); };
window.nextSlide = function() { window.changeSlide(currentSlideIdx + 1); };

// --- ABOUT SECTION LOGIC ---
function toggleAbout(btn) {
    const article = btn.closest('.about-article');
    const fullContent = article.querySelector('.about-full');
    
    if (fullContent.style.display === 'none') {
        fullContent.style.display = 'block';
        btn.innerHTML = 'Leer menos <i class="fas fa-chevron-up"></i>';
    } else {
        fullContent.style.display = 'none';
        btn.innerHTML = 'Leer más <i class="fas fa-chevron-down"></i>';
        // Opcional: hacer un pequeño scroll hacia arriba si el texto era muy largo
        // article.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// --- CONFIG DATA FETCH ---
async function fetchConfigWeb() {
    try {
        const res = await fetch(`${API_URL}/configuracion`);
        const conf = await res.json();
        if(conf.id) {
            globalConfig = conf;
            
            // Renderizar Banner (texto plano seguro)
            if (conf.banner_activo && conf.banner_texto) {
                const bannerDiv = document.getElementById('anuncio-banner');
                if(document.getElementById('anuncio-texto')) document.getElementById('anuncio-texto').textContent = conf.banner_texto;
                if(document.getElementById('anuncio-texto-dup')) document.getElementById('anuncio-texto-dup').textContent = conf.banner_texto;
                if(bannerDiv) bannerDiv.style.display = 'block';
            }

            // Renderizar Footer Textos
            if(document.getElementById('footer-email')) document.getElementById('footer-email').innerText = conf.email || '';
            if(document.getElementById('footer-telefono')) document.getElementById('footer-telefono').innerText = conf.telefono || '';
            if(document.getElementById('footer-direccion')) document.getElementById('footer-direccion').innerText = conf.direccion || '';
            
            // Renderizar Redes (solo URLs http/https válidas y escapadas)
            let redesHtml = '';
            const igUrl = conf.instagram_activo ? sanitizeSafeUrl(conf.instagram_url) : null;
            const fbUrl = conf.facebook_activo ? sanitizeSafeUrl(conf.facebook_url) : null;
            const twUrl = conf.twitter_activo ? sanitizeSafeUrl(conf.twitter_url) : null;
            const tkUrl = conf.tiktok_activo ? sanitizeSafeUrl(conf.tiktok_url) : null;
            if (igUrl) redesHtml += `<a href="${escapeHtml(igUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Instagram" style="color:white;"><i class="fab fa-instagram"></i></a>`;
            if (fbUrl) redesHtml += `<a href="${escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Facebook" style="color:white;"><i class="fab fa-facebook"></i></a>`;
            if (twUrl) redesHtml += `<a href="${escapeHtml(twUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Twitter" style="color:white;"><i class="fab fa-twitter"></i></a>`;
            if (tkUrl) redesHtml += `<a href="${escapeHtml(tkUrl)}" target="_blank" rel="noopener noreferrer" aria-label="TikTok" style="color:white;"><i class="fab fa-tiktok"></i></a>`;
            if(document.getElementById('footer-redes')) document.getElementById('footer-redes').innerHTML = redesHtml;
            
            // Configurar Botón Flotante de WhatsApp
            if (conf.telefono) {
                const waBtn = document.getElementById('wa-btn');
                if (waBtn) {
                    let cleanPhone = conf.telefono.replace(/\D/g, '');
                    // Si no tiene codigo de area argentino y arranca con 11, etc., asume AR
                    if (cleanPhone.length === 10) cleanPhone = '549' + cleanPhone;
                    waBtn.href = `https://wa.me/${cleanPhone}?text=Hola,%20me%20comunico%20desde%20tu%20página%20web%20y%20quería%20consultarte%20por...`;
                }
            }
            
            // Re-render UI ya que tenemos config ahora
            if(productos && productos.length > 0) renderProductos(productos);
            updateCartUI();
        }
    } catch(e) {
        console.error('Error obteniendo configuracion global:', e);
    }
}

function renderPriceHTML(prod) {
    const isUSD = userCurrency === 'USD';
    const hasDiscount = globalConfig && globalConfig.descuento_activo;
    const discountMult = hasDiscount ? (1 - globalConfig.descuento_porcentaje / 100) : 1;
    
    const priceARS = parseFloat(prod.precio) || 0;
    const finalARS = (priceARS * discountMult).toFixed(2);
    const priceUSD = parseFloat(prod.precio_usd || 0);
    const finalUSD = (priceUSD * discountMult).toFixed(2);

    if (isUSD && priceUSD > 0) {
        return `
            <p class="producto-precio">
                ${hasDiscount ? `<del class="precio-original">USD $${priceUSD.toFixed(2)}</del>` : ''}
                <span class="precio-actual">USD $${finalUSD}</span>
                <span class="precio-secundario">(ARS $${finalARS})</span>
            </p>
        `;
    } else {
        return `
            <p class="producto-precio">
                ${hasDiscount ? `<del class="precio-original">$${priceARS.toFixed(2)}</del>` : ''}
                <span class="precio-actual">$${finalARS}</span>
                ${priceUSD > 0 ? `<span class="precio-secundario">(USD $${finalUSD})</span>` : ''}
            </p>
        `;
    }
}

// Mostrar/Ocultar botón flotante de WhatsApp según el scroll
window.addEventListener('scroll', () => {
    const waBtn = document.getElementById('wa-btn');
    const scrollTopBtn = document.getElementById('scroll-top-btn');
    const heroSection = document.getElementById('inicio');
    
    const threshold = heroSection ? (heroSection.offsetHeight || 500) - 100 : 300;
    
    if (window.scrollY > threshold) {
        if (waBtn) { waBtn.style.opacity = '1'; waBtn.style.pointerEvents = 'auto'; }
        if (scrollTopBtn) { scrollTopBtn.style.opacity = '1'; scrollTopBtn.style.pointerEvents = 'auto'; }
    } else {
        if (waBtn) { waBtn.style.opacity = '0'; waBtn.style.pointerEvents = 'none'; }
        if (scrollTopBtn) { scrollTopBtn.style.opacity = '0'; scrollTopBtn.style.pointerEvents = 'none'; }
    }
});

let expForFilt = { cat: null, sub: null };
async function loadCategoriasMenu() {
  try {
    const res = await fetch('/api/categorias/tree');
    const categorias = await res.json();
    const dMenu = document.getElementById('nav-dropdown-menu');
    if (dMenu && Array.isArray(categorias) && categorias.length > 0) {
      dMenu.innerHTML = '';
      categorias.forEach(cat => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = '#productos';
        a.textContent = cat.nombre;
        a.addEventListener('click', () => filCat(cat.nombre));
        if (Array.isArray(cat.subcategorias) && cat.subcategorias.length > 0) {
          const icon = document.createElement('i');
          icon.className = 'fas fa-chevron-right';
          icon.style.fontSize = '10px';
          icon.style.marginLeft = '4px';
          a.appendChild(icon);
          li.appendChild(a);

          const ulSub = document.createElement('ul');
          ulSub.className = 'submenu';
          cat.subcategorias.forEach(sub => {
            const subLi = document.createElement('li');
            const subA = document.createElement('a');
            subA.href = '#productos';
            subA.textContent = sub;
            subA.addEventListener('click', () => filSub(cat.nombre, sub));
            subLi.appendChild(subA);
            ulSub.appendChild(subLi);
          });
          li.appendChild(ulSub);
        } else {
          li.appendChild(a);
        }
        dMenu.appendChild(li);
      });
    }
    const cGrid = document.getElementById('categorias-grid');
    if (cGrid && Array.isArray(categorias) && categorias.length > 0) {
      cGrid.innerHTML = '';
      categorias.forEach(cat => {
        const img = cat.imagen_url || 'img/logo.png';
        const card = document.createElement('a');
        card.href = '#productos';
        card.className = 'cat-card';
        card.addEventListener('click', () => filCat(cat.nombre));

        const imgWrap = document.createElement('div');
        imgWrap.className = 'cat-card-img';
        const imgEl = document.createElement('img');
        imgEl.src = img;
        imgEl.alt = cat.nombre;
        imgEl.width = 300;
        imgEl.height = 300;
        imgEl.loading = 'lazy';
        imgWrap.appendChild(imgEl);

        const info = document.createElement('div');
        info.className = 'cat-card-info';
        const h3 = document.createElement('h3');
        h3.textContent = cat.nombre;
        info.appendChild(h3);

        card.appendChild(imgWrap);
        card.appendChild(info);
        cGrid.appendChild(card);
      });

      // Hasta 4 categorías fijas; con más de 4, modo carrusel manual con flechas en desktop
      const prevBtn = document.getElementById('cat-prev-btn');
      const nextBtn = document.getElementById('cat-next-btn');
      if (categorias.length > 4) {
        cGrid.classList.add('is-carousel');
        if (prevBtn && nextBtn) {
          prevBtn.style.display = '';
          nextBtn.style.display = '';
          prevBtn.onclick = () => cGrid.scrollBy({ left: -280, behavior: 'smooth' });
          nextBtn.onclick = () => cGrid.scrollBy({ left: 280, behavior: 'smooth' });
        }
      } else {
        cGrid.classList.remove('is-carousel');
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
      }
    } else if (cGrid) {
      const catSec = document.querySelector('.categorias-cards-section');
      if (catSec) catSec.style.display = 'none';
    }
  } catch(e) { console.error(e); }
}
function filCat(c) { expForFilt.cat = c; expForFilt.sub = null; filtrarProductos(); }
function filSub(c, s) { expForFilt.cat = c; expForFilt.sub = s; filtrarProductos(); }

function scrollToProductos() {
    const sect = document.getElementById('productos');
    if (sect) {
        const offset = 80;
        const top = sect.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top, behavior: 'smooth' });
    }
}
