import { useEffect, useRef, useState } from 'react';
import { urlSer } from '../../../../App';
import { downloadAttachment, getAttachmentUrl, openAttachmentInNewTab, shareAttachment } from '../../../../utils/attachmentActions';
import { useAppInfo } from '../../../../context/context';
import { LoadingSpace } from '../LoadingSpace';
import { MoreOptions } from '../../components/MoreOptions';
import './mediaPreview.css';

export function isMediaAttachmentType(type = '') {
    return type.startsWith('image/') || type.startsWith('video/') || type.startsWith('audio/');
}

function getTutorialMediaType(media) {
    const extensionTypes = {
        mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg',
        mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac',
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    };

    try {
        const extension = new URL(media.url).pathname.split('.').pop()?.toLowerCase();
        return extensionTypes[extension] || (['video', 'short'].includes(media.format) ? 'video/unknown' : '');
    } catch {
        return ['video', 'short'].includes(media.format) ? 'video/unknown' : '';
    }
}

function getExternalVideoEmbedUrl(value) {
    try {
        const url = new URL(value);
        const host = url.hostname.replace(/^www\./, '');
        let videoId = '';

        if (host === 'youtu.be') videoId = url.pathname.split('/').filter(Boolean)[0] || '';
        if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
            videoId = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/)?.[1] || '';
        }
        if (/^[\w-]{6,}$/.test(videoId)) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1`;

        if (host === 'vimeo.com') {
            const vimeoId = url.pathname.split('/').filter(Boolean)[0] || '';
            if (/^\d+$/.test(vimeoId)) return `https://player.vimeo.com/video/${vimeoId}?autoplay=1`;
        }
    } catch {
        return '';
    }
    return '';
}

function normalizeTutorialMedia(media) {
    return {
        ...media,
        name: media.name || media.title || 'Tutorial',
        type: media.type || getTutorialMediaType(media),
        thumbnail_url: media.thumbnail_url || media.thumbnail,
        url: getAttachmentUrl(media),
    };
}

export function MediaPreview({ id, media }) {
    const { appInfo } = useAppInfo();
    const [info, setInfo] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [mediaError, setMediaError] = useState(false);
    const [message, setMessage] = useState('');
    const actionInProgress = useRef(null);

    const handleAction = async (action) => {
        if (!info?.url || actionInProgress.current) return;
        const actionToken = Symbol('mediaPreviewAction');
        actionInProgress.current = actionToken;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const result = await action(info);
            if (actionInProgress.current === actionToken) setMessage(result);
        } catch (actionError) {
            if (actionInProgress.current === actionToken) {
                setError(actionError instanceof TypeError
                    ? 'No se pudo acceder al archivo. Revisa tu conexión o ábrelo en una nueva pestaña.'
                    : actionError.message || 'No se pudo completar la acción.');
            }
        } finally {
            if (actionInProgress.current === actionToken) {
                actionInProgress.current = null;
                setBusy(false);
            }
        }
    };

    const actions = [
        { text: 'Descargar', icon: <i className="fa-solid fa-cloud-arrow-down" aria-hidden="true" />, action: () => handleAction(downloadAttachment) },
        { text: 'Compartir', icon: <i className="fa-solid fa-arrow-up-from-bracket" aria-hidden="true" />, action: () => handleAction(shareAttachment) },
        { text: 'Abrir en nueva pestaña', icon: <i className="fa-solid fa-up-right-from-square" aria-hidden="true" />, action: () => handleAction(openAttachmentInNewTab) },
    ];

    useEffect(() => {
        const controller = new AbortController();
        actionInProgress.current = null;
        setInfo(null);
        setLoading(true);
        setBusy(false);
        setError('');
        setMediaError(false);
        setMessage('');

        if (media) {
            try {
                setInfo(normalizeTutorialMedia(media));
            } catch (mediaLoadError) {
                setError(mediaLoadError.message || 'No se pudo cargar el archivo multimedia.');
            } finally {
                setLoading(false);
            }
            return () => {
                controller.abort();
                actionInProgress.current = null;
            };
        }

        const loadFile = async () => {
            try {
                const response = await fetch(`${urlSer}/getAttachedFiles`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-SGA-Company-Id': String(appInfo.company_id),
                    },
                    body: JSON.stringify({ company_id: appInfo.company_id, allowedDocs: [id] }),
                    signal: controller.signal,
                });
                if (!response.ok) throw new Error('No se pudo cargar el archivo.');
                const result = await response.json();
                const file = result[0] === true && result[1]?.find(item => String(item.id) === String(id));
                if (!file?.url) throw new Error('No se encontró el archivo adjunto.');
                const url = getAttachmentUrl(file);
                if (!controller.signal.aborted) setInfo({ ...file, url });
            } catch (loadError) {
                if (!controller.signal.aborted) setError(loadError.message || 'No se pudo cargar el archivo.');
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        if (id != null && appInfo.company_id != null) loadFile();
        else setLoading(false);

        return () => {
            controller.abort();
            actionInProgress.current = null;
        };
    }, [id, media, appInfo.company_id]);

    const renderMedia = () => {
        if (mediaError || !isMediaAttachmentType(info?.type)) {
            return (
                <div className="unsupportedMedia">
                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true" />
                    <p>{mediaError ? 'No se pudo reproducir este archivo en el navegador.' : 'Este formato no se puede reproducir aquí.'}</p>
                    <button type="button" className="mediaPreviewLink" onClick={() => handleAction(openAttachmentInNewTab)}>
                        Abrir en nueva pestaña
                    </button>
                </div>
            );
        }

        if (info.type.startsWith('image/')) {
            return <img className="mediaImage" src={info.url} alt={info.name || 'Imagen adjunta'} onError={() => setMediaError(true)} />;
        }

        if (info.type.startsWith('video/')) {
            const embedUrl = getExternalVideoEmbedUrl(info.url);
            if (embedUrl) {
                return (
                    <iframe
                        className="mediaEmbed"
                        src={embedUrl}
                        title={info.name || 'Video tutorial'}
                        allow="autoplay; encrypted-media; picture-in-picture; web-share"
                        allowFullScreen
                    />
                );
            }
            return (
                <video
                    className="mediaVideo"
                    src={info.url}
                    autoPlay
                    controls
                    playsInline
                    preload="metadata"
                    poster={info.thumbnail_url || undefined}
                    aria-label={info.name || 'Video adjunto'}
                    onError={() => setMediaError(true)}
                >
                    Tu navegador no puede reproducir este video.
                </video>
            );
        }

        return (
            <div className="audioPlayer">
                <i className="fa-solid fa-file-audio" aria-hidden="true" />
                <strong>{info.name || 'Archivo de audio'}</strong>
                <audio controls preload="metadata" aria-label={info.name || 'Audio adjunto'} onError={() => setMediaError(true)}>
                    <source src={info.url} type={info.type} />
                    Tu navegador no puede reproducir este audio.
                </audio>
            </div>
        );
    };

    return (
        <section className="mediaPreview" aria-label="Previsualización multimedia">
            {loading ? <LoadingSpace title="Cargando archivo multimedia" /> : (
                <>
                    <header className="headPreview">
                        <div className="mediaIdentity">
                            <i className={`fa-solid ${info?.type?.startsWith('video/') ? 'fa-photo-film' : info?.type?.startsWith('audio/') ? 'fa-file-audio' : 'fa-file-image'}`} aria-hidden="true" />
                            <strong title={info?.name}>{info?.name || 'Archivo multimedia'}</strong>
                        </div>
                        <div className="mediaActions">
                            <button
                                type="button"
                                className="previewAction"
                                aria-label="Descargar archivo multimedia"
                                title="Descargar"
                                disabled={busy || !info?.url}
                                onClick={() => handleAction(downloadAttachment)}
                            >
                                <i className="fa-solid fa-cloud-arrow-down" aria-hidden="true" />
                            </button>
                            {info?.url && !busy && <MoreOptions options={actions} />}
                        </div>
                    </header>
                    <div className="mediaPreviewContent">
                        {error || mediaError ? (
                            <p className="mediaNotice" role="alert">
                                {error || 'No se pudo reproducir este archivo en el navegador.'}
                            </p>
                        ) : (
                            <>
                                {message && <p className="mediaNotice" role="status">{message}</p>}
                                {info?.url ? renderMedia() : <p className="mediaNotice" role="alert">No se pudo cargar el recurso.</p>}
                            </>
                        )}
                    </div>
                </>
            )}
        </section>
    );
}
