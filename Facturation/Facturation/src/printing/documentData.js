// La configuración y los datos de la empresa pueden traer la imagen en campos distintos.
export function companyPrintLogo(company) {
    return [company?.config?.img, company?.config?.logo, company?.img, company?.logo]
        .find(value => typeof value === 'string' &&
            /^(https:\/\/[^\s]+|data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+)$/i.test(value)) ?? '';
}

export function cashReceiptData(info, appInfo, showBarcode) {
    const { company_key, legal_name, company_mail, phone, time_zone } = appInfo;
    const { doc_id, doc_type, ownSerial, instance_id, instanceOwnSerial, processCode,
        thirdParty_name, description, total, paymentMethod, concept, concept_name, created_at, business_time_zone } = info;
    return {
        company: { company_key, legal_name, company_mail, phone, logo: companyPrintLogo(appInfo), time_zone },
        receipt: { doc_id, doc_type, ownSerial, instance_id, instanceOwnSerial, processCode,
            thirdParty_name, description, total, concept, concept_name, created_at, business_time_zone,
            paymentMethod: paymentMethod.map(({ name, value }) => ({ name, value })) },
        showBarcode: Boolean(showBarcode)
    };
}

export function clientOrderData(info, appInfo, showBarcode) {
    const { company_key, legal_name, company_mail, phone, time_zone } = appInfo;
    return {
        company: { company_key, legal_name, company_mail, phone, logo: companyPrintLogo(appInfo), time_zone },
        order: {
            ...info,
            services: info.services ?? info.productsServices,
            subtotal: info.subtotal ?? info.subTotal ?? (info.taxBases?.length ? undefined : info.total)
        },
        showBarcode: Boolean(showBarcode)
    };
}
