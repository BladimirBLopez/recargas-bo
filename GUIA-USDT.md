# Activar el pago con USDT (BEP20)

Sigue este orden. El botón de USDT queda apagado hasta el paso 5.

1. **NOWPayments (cuenta del dueño)**
   - Agrega la billetera del dueño que reciba **USDT BSC (BEP20)**.
   - Crea una **API key**.
   - En Settings > Payments > Instant payment notifications, crea la **IPN secret key**. Se muestra completa una sola vez: guárdala.
2. **Neon:** abre el SQL Editor y ejecuta `scripts/cripto_pagos.sql`. Solo agrega una tabla nueva.
3. **Vercel > Settings > Environment Variables (Production):**
   - `NOWPAYMENTS_API_KEY`
   - `NOWPAYMENTS_IPN_SECRET`
   - `SITE_URL` = `https://flakitogaming.store`
4. Publica el código.
5. En `/admin/ajustes` > **Pagos con USDT**: escribe el tipo de cambio, marca los pagos que quieras mostrar y guarda.
6. Haz una compra real pequeña, por encima del mínimo que muestra el panel. Revisa que:
   - el pedido pase a PAGADO y luego a ENTREGADO,
   - el dinero llegue a la billetera del dueño,
   - llegue el aviso de Telegram.

## Binance (envío a Binance ID)
- En Vercel: `BINANCE_ID`, `BINANCE_API_KEY` y `BINANCE_API_SECRET`, de la cuenta del dueño.
- La API key debe ser **solo de lectura** (Enable Reading). No actives retiros, trading ni transferencias.
- No cobra comisión y no tiene el mínimo de NOWPayments. El cliente debe enviar el monto exacto.
- Un pago con otro monto o tarde avisa por Telegram y se resuelve a mano en Pedidos.

## Para el día a día
- **Tipo de cambio:** no se actualiza solo. Cámbialo en Ajustes cuando suba o baje el dólar.
- **Pagos por resolver:** en `/admin/pagos`. "Aceptar y entregar" pide la recarga. "Ya lo resolví" solo lo quita de la lista.
- **Devoluciones:** se hacen a mano.
- **Apagar USDT:** desmarca la casilla en Ajustes.
- Nunca pongas las llaves en el código ni en un chat.
