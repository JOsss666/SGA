import { postInfo } from '../../../utils/functions';

const base = '/api/tutorials/v1';

export const tutorialsApi = {
    list: (companyId, filters) => postInfo(`${base}/list`, { company_id: companyId, ...filters }),
    categories: companyId => postInfo(`${base}/categories`, { company_id: companyId }),
    keywords: companyId => postInfo(`${base}/keywords`, { company_id: companyId }),
    registerView: (companyId, id) => postInfo(`${base}/view`, { company_id: companyId, id })
};

function formatDuration(totalSeconds) {
    if (!totalSeconds) return '';
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

function formatModifiedDate(updatedAt, businessTimeZone) {
    if (!updatedAt) return '';
    const date = new Date(updatedAt);
    if (Number.isNaN(date.getTime())) return '';
    const formattedDate = new Intl.DateTimeFormat('es-CO', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: businessTimeZone || 'UTC'
    }).format(date);
    return `SGA 360 | ${formattedDate}`;
}

export function toVideo(tutorial) {
    const channel = tutorial.categories.map(category => category.name).join(', ') || 'SGA 360';
    return {
        id: tutorial.id,
        title: tutorial.name,
        description: tutorial.description,
        url: tutorial.url,
        format: tutorial.format,
        featured: tutorial.is_featured,
        viewCount: Number(tutorial.view_count) || 0,
        modified: formatModifiedDate(tutorial.updated_at, tutorial.business_time_zone),
        duration: tutorial.format === 'document' ? 'Documento' : formatDuration(tutorial.duration_seconds),
        thumbnail: tutorial.thumbnail_url,
        channel,
        creator: channel.charAt(0).toUpperCase()
    };
}
