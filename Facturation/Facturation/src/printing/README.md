# Plantillas de impresión

Desde Facturación importa `printTemplate` de `src/utils/functions.js`.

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

Para agregar un formato, crea una función asíncrona en un archivo JS de esta carpeta que reciba los datos y devuelva un fragmento HTML. Impórtala en index.js y agrega su nombre al Map. Usa text() para los valores del usuario, amount() para importes, await qr() para enlaces y barcode() para CODE128. El recibo acepta logo como URL de datos PNG, JPEG o WebP en data.logo. Para una orden incluye receipt.instance_id, receipt.instanceOwnSerial y showBarcode.

Facturación selecciona la plantilla y genera el HTML en la web. Electron solo recibe el HTML. El canal print-html confirma la aceptación del trabajo por el sistema. En instalaciones anteriores se usa print-receipt sin confirmación. Ninguno garantiza la salida física.

Para actualizar un diseño edita su archivo, despliega Facturación y recarga la ventana de SGA. En localhost actualiza el código del servidor Vite correspondiente. No hace falta empaquetar Electron por cambios en estas plantillas.

Desde la raíz ejecuta `node --test Facturation/Facturation/src/printing/tests/receipt.test.js`. Para generar HTML sin imprimir usa renderTemplate({ template, data }) de index.js.
