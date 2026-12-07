// Dependencias inyectadas: reutiliza los helpers sin abrir conexiones al importar.
import { decimal, fail, id, money } from '../inputValidators.js';
import { buildPresetItems, expandPresets, normalizePresets, registerPresetMovements } from '../presetMovementService.js';

// Modo products: los ítems ya son productos con su valor unitario diligenciado en
// el formulario. No se expanden presets ni se leen precios de componentValues.
function normalizeProducts(products) {
    if (!Array.isArray(products) || !products.length || products.length > 1000) fail('items debe contener entre 1 y 1000 productos.');
    return products.map((item, index) => ({
        product_id: id(item?.product_id ?? item?.id ?? item?.service_id, `items[${index}].product_id`),
        units: decimal(item?.units, `items[${index}].units`, true),
        unit_value: money(decimal(item?.unit_value, `items[${index}].unit_value`)),
        description: item?.sell_desc ?? item?.description ?? ''
    }));
}

// Tarea exclusiva de 4K 360: su entrega total avanza el proceso OP.
const DELIVERY_ADVANCE_COMPANY_ID = '7';

/**
 * paramDoc: company_id, store_id, thirdParty_id, created_by, description, attached e
 * instancias opcionales. El manejo de items depende del modo:
 *  - Presets: items [{ id|preset_id, units, areaWidth?, areaHeight? }] + componentValues { [product_id]: unit_value }.
 *    Si un componente usa área, units se multiplica por ancho y alto antes de expandirlo.
 *    Los precios salen del config; los presets se expanden en sus productos-componente.
 *  - Products: items [{ product_id|id, units, unit_value, sell_desc }] SIN componentValues.
 *    El valor unitario lo trae cada ítem desde el formulario.
 * En ambos casos los valores son por unidad de producto. No se infieren precios ni impuestos.
 */
export function createNexo360Service({ withTransaction, registerDocument, registerPurchaseItems, linkDocumentInstances, advanceProcessInstance, createProcessInstance }) {
    // La lógica de presets vive en presetMovementService; aquí solo se resuelve la transacción.
    async function transformPresets(presets, { company_id, client } = {}) {
        const companyId = id(company_id, 'company_id');
        const normalized = normalizePresets(presets);
        const transform = async connection =>
            (await expandPresets(connection, { company_id: companyId, presets: normalized })).components;
        return client ? transform(client) : withTransaction(transform);
    }

    async function generateClientOrder(paramDoc, options = {}) {
        if (!paramDoc || typeof paramDoc !== 'object' || Array.isArray(paramDoc)) fail('paramDoc debe ser un objeto.');
        const info = {
            company_id: id(paramDoc.company_id, 'company_id'), store_id: id(paramDoc.store_id, 'store_id'),
            thirdParty_id: id(paramDoc.thirdParty_id, 'thirdParty_id'), created_by: id(paramDoc.created_by, 'created_by'),
            doc_type: 'Client Order', status: 'active', description: paramDoc.description ?? '', attached: paramDoc.attached ?? []
        };
        const componentValues = paramDoc.componentValues;
        // El config decide el modo: con componentValues -> presets (precios del config);
        // sin componentValues -> products (el ítem ya trae su unit_value del formulario).
        // Con priceList_id (la del cliente, consultada por el formulario) el precio sale de
        // "Inventory"."priceList_items".unit_price; componentValues queda como modo legado
        // cuando no llega lista.
        const priceListId = paramDoc.priceList_id == null || paramDoc.priceList_id === ''
            ? null : id(paramDoc.priceList_id, 'priceList_id');
        const usePresets = priceListId != null
            || (componentValues != null && typeof componentValues === 'object' && !Array.isArray(componentValues));
        const presets = usePresets ? normalizePresets(paramDoc.items) : null;
        const productItems = usePresets ? null : normalizeProducts(paramDoc.items);
        const requestedInstances = Array.isArray(paramDoc.instances) && paramDoc.instances.length
            ? paramDoc.instances
            : paramDoc.instance_id == null || paramDoc.instance_id === '' ? [] : [paramDoc.instance_id];
        const instanceIds = [...new Set(requestedInstances.map(instance => id(
            typeof instance === 'object' && instance !== null ? instance.instance_id ?? instance.id : instance, 'instance_id'
        )))];

        const execute = async client => {
            const scope = await client.query(`
                SELECT
                    EXISTS (SELECT 1 FROM "Ecosystem".stores WHERE company_id = $1 AND id = $2) AS store_ok,
                    EXISTS (SELECT 1 FROM "Ecosystem".thirdparties WHERE company_id = $1 AND id = $3) AS third_party_ok,
                    EXISTS (SELECT 1 FROM "Ecosystem".users WHERE company_id = $1 AND user_id = $4 AND status = 'active') AS user_ok;
            `, [info.company_id, info.store_id, info.thirdParty_id, info.created_by]);
            const availability = scope.rows[0];
            if (!availability?.store_ok || !availability.third_party_ok || !availability.user_ok) {
                fail('La tienda, el tercero o el usuario no están disponibles para la compañía.', 422);
            }
            info.instances = [];
            if (instanceIds.length) {
                const instances = await client.query(`
                    SELECT id, step_id, "thirdParty_id" FROM "Process".process_instance
                    WHERE company_id = $1 AND id = ANY($2::bigint[]) AND status = 'active' FOR SHARE;
                `, [info.company_id, instanceIds]);
                info.instances = instanceIds.map(instanceId => {
                    const instance = instances.rows.find(row => String(row.id) === instanceId);
                    if (!instance || String(instance.thirdParty_id) !== info.thirdParty_id || !instance.step_id) {
                        fail(`La instancia ${instanceId} no está disponible para este cliente y compañía.`, 422);
                    }
                    return { instance_id: instanceId, step_id: instance.step_id };
                });
            }
            info.instance_id = info.instances[0]?.instance_id;
            info.step_id = info.instances[0]?.step_id;
            let presetLines = null;
            if (usePresets) {
                const built = await buildPresetItems(client, {
                    company_id: info.company_id, thirdParty_id: info.thirdParty_id,
                    priceListId, componentValues, presets
                });
                info.items = built.items;
                presetLines = built.lines;
            } else {
                // Modo products: validar existencia/estado de cada producto en la compañía,
                // igual que transformPresets lo garantiza para los componentes de un preset.
                const productIds = [...new Set(productItems.map(item => item.product_id))];
                const available = await client.query(`
                    SELECT id FROM "Inventory"."products&services"
                    WHERE company_id = $1 AND id = ANY($2::bigint[]) AND status = 'active';
                `, [info.company_id, productIds]);
                const availableIds = new Set(available.rows.map(row => String(row.id)));
                const missing = productIds.filter(productId => !availableIds.has(productId));
                if (missing.length) fail(`Productos no disponibles para la compañía: ${missing.join(', ')}.`, 422);
                info.items = productItems.map(item => ({
                    product_id: item.product_id, service_id: item.product_id,
                    units: item.units, unit_value: item.unit_value,
                    total: money(item.units * item.unit_value), description: item.description
                }));
            }
            info.subTotal = money(info.items.reduce((sum, item) => sum + item.total, 0));
            info.total = info.subTotal;
            // Rechaza diferencias: evita perder impuestos u otros importes aún no traducidos.
            for (const field of ['subTotal', 'total']) {
                if (paramDoc[field] !== undefined && money(decimal(paramDoc[field], field)) !== info[field]) {
                    fail(`${field} no coincide con los importes de los productos del preset.`);
                }
            }
            const document = await registerDocument(info, { client, includeProcessFields: true });
            if (!document?.id) throw new Error('No se pudo registrar la orden de cliente.');
            const itemsResult = await registerPurchaseItems(info, document.id, { client });
            if (itemsResult?.status !== 'OK') throw new Error('No se pudieron registrar todos los ítems.');
            if (presetLines) {
                await registerPresetMovements(client, {
                    company_id: info.company_id, doc_id: document.id, lines: presetLines,
                    movementIds: (itemsResult.items ?? []).map(item => item.id)
                });
            }
            const processResult = await linkDocumentInstances(document.id, info, { client });
            if (processResult?.status === 'Error') throw new Error('No se pudieron vincular los procesos.');
            return {
                status: 'OK', id: document.id, doc_id: document.id, ownSerial: document.ownSerial,
                total: info.total, items: info.items,
                steps: [
                    { name: 'registerDocument', status: 'OK', id: document.id },
                    { ...itemsResult, name: 'registerServiceMovements' },
                    { ...processResult, name: 'linkDocumentInstances' }
                ]
            };
        };
        return options.client ? execute(options.client) : withTransaction(execute);
    }

    async function createCaralNexo360Order({ payload, context, doc_id }, { client }) {
        const values = payload.values;
        let orderContext = context;
        if (context.instance_id) {
            const progress = await advanceProcessInstance(client, {
                company_id: context.company_id, instance_id: context.instance_id,
                previous_step: context.step_id, user_id: context.created_by,
                // Avance del sistema para crear la orden: no se valida el rol del responsable.
                bypassRoll: true,
                description: `ParamDoc #${doc_id} registrado; avance para crear Client Order.`
            });
            if (!progress.success) fail(progress.message ?? 'No hay una etapa siguiente para crear la orden.', 422);
            const stepId = id(progress.nextStepId, 'step_instance');
            orderContext = { ...context, step_id: stepId,
                instances: [{ instance_id: context.instance_id, step_id: stepId }] };
        }
        const order = await generateClientOrder({
            ...values,
            ...orderContext,
            items: values.items,
            componentValues: context.componentValues,
            // La lista la consulta el formulario según el cliente; generateClientOrder la revalida.
            priceList_id: values.priceList_id,
            attached: values.artworkFiles ?? [],
            description: values.description ?? ''
        }, { client });
        // Los subprocesos ya NO se crean al generar la Client Order. La orden queda
        // ligada a su proceso padre (en generateClientOrder) y los subprocesos se
        // crean después, durante la asignación a proveedores (supplierDelegationService).
        const subprocess = null;
        await client.query(`
            INSERT INTO "Ecosystem".documents_group (main_doc_id, doc_id)
            VALUES ($1, $2);
        `, [doc_id, order.id]);
        return { ...order, instance_id: orderContext.instance_id ?? null, step_instance: orderContext.step_id ?? null, subprocess };
    }

    // Avance del sistema dentro de la transacción de la entrega: si una orden no
    // puede avanzar, tampoco se registra la entrega.
    async function advanceDeliveredInstances(client, { context, doc_id, instances }) {
        for (const { instance_id, own_serial, step_id } of instances) {
            const rejected = reason => fail(
                `No se pudo avanzar la orden #${own_serial ?? instance_id}: ${reason} La orden de entrega no se registró.`,
                409
            );
            let progress;
            try {
                progress = await advanceProcessInstance(client, {
                    company_id: context.company_id,
                    instance_id,
                    previous_step: step_id,
                    user_id: context.user_id ?? context.created_by,
                    // Quien registra la entrega no necesita el rol del paso siguiente.
                    bypassRoll: true,
                    description: `Orden de entrega #${doc_id} registrada.`,
                });
            } catch (error) {
                // Los errores de base de datos traen code; solo las reglas del proceso se muestran.
                if (error.code) throw error;
                rejected(error.message);
            }
            if (!progress.success) rejected(progress.message);
        }
        return instances.map(({ instance_id }) => instance_id);
    }

    async function create4KDeliveryOrder({ payload, context, doc_id }, { client }) {
        const values = payload?.values ?? {};
        const parentInstanceIds = Array.isArray(values.parentInstanceIds)
            ? [
                  ...new Set(
                      values.parentInstanceIds.map((value, index) =>
                          id(value, `parentInstanceIds[${index}]`)
                      )
                  ),
              ]
            : [];

        if (!parentInstanceIds.length || parentInstanceIds.length > 100) {
            fail(
                'La orden de entrega debe incluir entre 1 y 100 órdenes de producción.',
                422
            );
        }

        const deliveryNumber = String(values.deliveryNumber ?? '').trim();
        const deliveredBy = String(values.authorizedName ?? '').trim();
        const deliveryDate = String(values.deliveryDate ?? '').trim();
        const deliveryTime = String(values.deliveryTime ?? '').trim();

        if (!deliveryNumber) {
            fail('El número de la orden de entrega es obligatorio.');
        }
        if (!deliveredBy) {
            fail('El nombre de quien entrega es obligatorio.');
        }
        if (!deliveryDate) {
            fail('La fecha de entrega es obligatoria.');
        }

        const instanceResult = await client.query(
            `
                SELECT
                    instance.id::text AS instance_id,
                    instance.process_id::text AS process_id,
                    instance."ownSerial"::text AS own_serial,
                    instance.step_id::text AS step_id,
                    step.name AS step_name
                FROM "Process".process_instance instance
                LEFT JOIN "Process".process_steps step
                  ON step.id = instance.step_id
                 AND step.process_id = instance.process_id
                 AND step.company_id = instance.company_id
                WHERE instance.company_id = $1
                  AND instance.id = ANY($2::bigint[])
                  AND instance.parent_id IS NULL
                ORDER BY instance.id
                FOR UPDATE OF instance;
            `,
            [context.company_id, parentInstanceIds]
        );

        if (instanceResult.rows.length !== parentInstanceIds.length) {
            fail(
                'Una o más órdenes de producción no existen para esta empresa.',
                404
            );
        }

        // Requisito obligatorio: solo se entrega lo que está en la etapa de terminado.
        const unfinishedInstances = instanceResult.rows.filter(
            ({ step_name }) =>
                String(step_name ?? '').trim().toLowerCase() !== 'terminando'
        );

        if (unfinishedInstances.length) {
            fail(
                `Todas las órdenes de producción deben estar en la etapa "Terminando". Pendientes: ${unfinishedInstances
                    .map(({ instance_id, own_serial, step_name }) =>
                        `#${own_serial ?? instance_id} (${step_name ?? 'sin etapa'})`
                    )
                    .join(', ')}. La orden de entrega no se registró.`,
                409
            );
        }

        const processIds = [
            ...new Set(instanceResult.rows.map(({ process_id }) => process_id)),
        ];

        const deliveryStepResult = await client.query(
            `
                SELECT DISTINCT ON (process_id)
                    process_id::text AS process_id,
                    id::text AS step_id
                FROM "Process".process_steps
                WHERE company_id = $1
                  AND process_id = ANY($2::bigint[])
                  AND LOWER(BTRIM(name)) = LOWER($3)
                ORDER BY process_id, "order" ASC, id ASC;
            `,
            [context.company_id, processIds, 'Entregado a cliente']
        );

        const deliveryStepByProcess = new Map(
            deliveryStepResult.rows.map(({ process_id, step_id }) => [
                process_id,
                step_id,
            ])
        );

        const instancesWithoutDeliveryStep = instanceResult.rows.filter(
            ({ process_id }) => !deliveryStepByProcess.has(process_id)
        );

        if (instancesWithoutDeliveryStep.length) {
            fail(
                `No se encontró el paso "Entregado a cliente" en el proceso de la(s) orden(es) ${instancesWithoutDeliveryStep
                    .map(({ instance_id }) => `#${instance_id}`)
                    .join(', ')}. La orden de entrega no se registró.`,
                409
            );
        }

        const linked = await linkDocumentInstances(
            doc_id,
            {
                company_id: context.company_id,
                // Se muestra bajo "Entregado a cliente" en la línea de tiempo,
                // sin modificar process_instance.step_id ni avanzar el proceso.
                instances: instanceResult.rows.map(({ instance_id, process_id }) => ({
                    instance_id,
                    step_id: deliveryStepByProcess.get(process_id),
                })),
            },
            { client }
        );

        if (linked?.status !== 'OK') {
            fail('No se pudo vincular la orden de entrega con los procesos.', 500);
        }

        // Una entrega parcial deja el proceso en "Terminando" para entregar el resto.
        const advancedInstances =
            String(context.company_id) === DELIVERY_ADVANCE_COMPANY_ID && values.deliveryType === 'Total'
                ? await advanceDeliveredInstances(client, { context, doc_id, instances: instanceResult.rows })
                : [];

        return {
            id: doc_id,
            doc_id,
            deliveryNumber,
            advancedInstances,
            deliveredBy,
            receiverName: String(values.receiverName ?? '').trim() || null,
            deliveryDate,
            deliveryTime: deliveryTime || null,
            linkedInstances: instanceResult.rows.map(({ instance_id }) => instance_id),
            linkedStep: 'Entregado a cliente',
        };
    }
    return { generateClientOrder, transformPresets, createCaralNexo360Order, create4KDeliveryOrder };
}

export default createNexo360Service;


