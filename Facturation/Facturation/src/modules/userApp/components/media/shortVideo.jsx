import './shortVideo.css';
import { MoreOptions } from '../MoreOptions';

export function ShortVideo({ video, onOpen, onShare }) {
    const options = [
        { text: 'Copiar enlace', icon: <i className="fa-solid fa-share" aria-hidden="true" />, action: () => onShare(video) },
    ];
    const linkProps = { href: video.url, target: '_blank', rel: 'noopener noreferrer', onClick: () => onOpen(video) };

    return (
        <article className="shortVideo">
            <a className="shortVideoThumbnail" {...linkProps} tabIndex={-1} aria-hidden="true">
                {video.thumbnail
                    ? <img src={video.thumbnail} alt="" loading="lazy" />
                    : <i className="shortVideoPlaceholder fa-solid fa-circle-play" />}
                <span className="shortVideoBadge">▶</span>
            </a>
            <div className="shortVideoDetails">
                <h3 title={video.description}><a {...linkProps}>{video.title}</a></h3>
                <p>{video.modified}</p>
                <MoreOptions options={options} />
            </div>
        </article>
    );
}
