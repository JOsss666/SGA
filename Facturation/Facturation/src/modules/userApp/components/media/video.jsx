import './video.css';
import { MoreOptions } from '../MoreOptions';

export function Video({ video, onOpen, onShare }) {
    const options = [
        { text: 'Copiar enlace', icon: <i className="fa-solid fa-share" aria-hidden="true" />, action: () => onShare(video) },
    ];
    const linkProps = { href: video.url, target: '_blank', rel: 'noopener noreferrer', onClick: () => onOpen(video) };

    return (
        <article className="video">
            <a className="videoThumbnail" {...linkProps} tabIndex={-1} aria-hidden="true">
                {video.thumbnail
                    ? <img src={video.thumbnail} alt="" loading="lazy" />
                    : <i className="videoPlaceholder fa-solid fa-circle-play" />}
                {video.duration && <span className="videoDuration">{video.duration}</span>}
            </a>
            <div className="videoDetails">
                <span className="videoAvatar" aria-hidden="true">{video.creator}</span>
                <div className="videoCopy">
                    <h3 title={video.description}><a {...linkProps}>{video.title}</a></h3>
                    <p className="videoChannel">{video.channel}</p>
                    <p>{video.modified}</p>
                </div>
                <MoreOptions options={options} />
            </div>
        </article>
    );
}
