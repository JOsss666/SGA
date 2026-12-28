# Plantillas de impresión

Facturación usa `clientOrderV1` para órdenes de cliente, con el QR del documento
al final. La selección compartida está en `clientOrderTemplate`, en `index.js`.
También incluye
`sellInvoice` para facturas de venta y `cashReceipt` para recibos de caja.
Las acciones de creación y reimpresión utilizan los adaptadores existentes
`printClientOrder`, `printSellInvoice` y `printCashRecipt` de
`src/utils/functions.js`. Se conserva también `clientOrderV2`, con el QR arriba.

Para generar un trabajo desde Facturación se puede importar `printTemplate`
de `src/utils/functions.js`.

```js
await printTemplate('cashReceipt', {
    company: { company_key: 'demo', legal_name: 'Mi empresa' },
    receipt: {
        doc_id: 21, ownSerial: 5, thirdParty_name: 'Cliente',
        concept: 'Abono', total: 12500,
        paymentMethod: [{ name: 'Efectivo', value: 12500 }]
    }
});
```

Una factura también puede generarse sin el adaptador de los formularios.

```js
await printTemplate('sellInvoice', {
    company: { company_key: 'demo', legal_name: 'Mi empresa', time_zone: 'America/Bogota' },
    invoice: {
        doc_id: 30, ownSerial: 8, thirdParty_name: 'Cliente',
        items: [{ name: 'Servicio', units: 2, unit_value: 10000 }],
        taxes: [], total: 20000, paymentMethods: [{ name: 'Efectivo', value: 20000 }]
    },
    showBarcode: false
});
```

Los documentos admiten `created_at` y `business_time_zone`. Si falta la fecha,
se muestra la fecha de generación. Si falta la zona de la compañía, el equipo
usa su zona local. Para incluir el QR de proceso y el código de barras, envía
`instance_id`, `instanceOwnSerial` y `showBarcode` en los campos correspondientes
del documento y del trabajo.

Para agregar un formato, crea una función asíncrona en un archivo JS de esta carpeta que reciba los datos y devuelva un fragmento HTML. Impórtala en index.js y agrega su nombre al Map. Usa text() para los valores del usuario, amount() para importes, await qr() para enlaces y barcode() para CODE128. El recibo acepta logo como URL HTTPS o URL de datos PNG, JPEG o WebP en `company.logo` o `data.logo`.

Facturación selecciona la plantilla y genera el HTML en la web. Electron solo recibe el HTML. El canal print-html confirma la aceptación del trabajo por el sistema. En instalaciones anteriores se usa print-receipt sin confirmación. Ninguno garantiza la salida física.

Para actualizar un diseño edita su archivo, despliega Facturación y recarga la ventana de SGA. En localhost actualiza el código del servidor Vite correspondiente. No hace falta empaquetar Electron por cambios en estas plantillas.

Desde la raíz ejecuta `node --test Facturation/Facturation/src/printing/tests/*.test.js`. Para generar HTML sin imprimir usa renderTemplate({ template, data }) de index.js.
