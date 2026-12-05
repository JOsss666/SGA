import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppInfo, useNotifications } from '../../../context/context';
import { BoldTitle } from '../components/BoldTitle';
import { DescriptionSpan } from '../components/DescriptionSpan';
import { SearchBar } from '../components/SearchBar';
import { TagIndicator } from '../components/TagIndicator';
import { Video } from '../components/media/video';
import { ShortVideo } from '../components/media/shortVideo';
import { toVideo, tutorialsApi } from './tutorialsData';
import './Tutorials.css';

const pageSize = 24;

export function Tutorials() {
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const companyId = appInfo?.company_id;

    const [query, setQuery] = useState('');
    const [search, setSearch] = useState('');
    const [categories, setCategories] = useState([]);
    const [keywords, setKeywords] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [selectedKeywords, setSelectedKeywords] = useState([]);
    const [videos, setVideos] = useState([]);
    const [total, setTotal] = useState(0);
    const [status, setStatus] = useState('loading');
    const [loadingMore, setLoadingMore] = useState(false);
    // Descarta respuestas de filtros que ya no están vigentes.
    const requestRef = useRef(0);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(query.trim()), 300);
        return () => clearTimeout(timer);
    }, [query]);

    // Los filtros son un apoyo: si fallan, la lista sigue funcionando sin ellos.
    useEffect(() => {
        if (!companyId) return;
        tutorialsApi.categories(companyId).then(data => setCategories(data.categories)).catch(() => setCategories([]));
        tutorialsApi.keywords(companyId).then(data => setKeywords(data.keywords)).catch(() => setKeywords([]));
    }, [companyId]);

    const load = useCallback(async (offset) => {
        if (!companyId) return;
        const request = ++requestRef.current;
        if (offset) setLoadingMore(true);
        else setStatus('loading');
        try {
            const data = await tutorialsApi.list(companyId, {
                limit: pageSize,
                offset,
                ...(search ? { search } : {}),
                ...(selectedCategory ? { category_ids: [selectedCategory] } : {}),
                ...(selectedKeywords.length ? { keywords: selectedKeywords } : {})
            });
            if (request !== requestRef.current) return;
            const page = data.tutorials.map(toVideo);
            setVideos(previous => offset ? [...previous, ...page] : page);
            // Una página vacía más allá del final no trae el total: no queda nada por cargar.
            setTotal(offset && !page.length ? offset : data.total);
            setStatus('ready');
        } catch {
            if (request !== requestRef.current) return;
            if (offset) {
                addNotification({ type: 'error', title: 'No se pudieron cargar más tutoriales', description: 'Inténtalo de nuevo.' });
            } else {
                setStatus('error');
            }
        } finally {
            if (request === requestRef.current) setLoadingMore(false);
        }
        // addNotification se recrea en cada render; incluirla repetiría la consulta.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [companyId, search, selectedCategory, selectedKeywords]);

    useEffect(() => { load(0); }, [load]);

    const openTutorial = (video) => {
        // El conteo no debe impedir que el tutorial se abra.
        tutorialsApi.registerView(companyId, video.id).catch(() => {});
    };

    const shareTutorial = async (video) => {
        try {
            await navigator.clipboard.writeText(video.url);
            addNotification({ type: 'success', title: 'Enlace copiado', description: video.title });
        } catch {
            addNotification({ type: 'error', title: 'No se pudo copiar el enlace', description: video.title });
        }
    };

    const toggleKeyword = (keyword) => setSelectedKeywords(previous => previous.includes(keyword)
        ? previous.filter(item => item !== keyword)
        : [...previous, keyword]);

    const clearFilters = () => {
        setQuery('');
        setSearch('');
        setSelectedCategory(null);
        setSelectedKeywords([]);
    };

    const isFiltering = Boolean(search || selectedCategory || selectedKeywords.length);
    const longVideos = videos.filter(video => video.format !== 'short');
    const shortVideos = videos.filter(video => video.format === 'short');
    // El total de la API incluye los cortos, que se muestran en su propia fila.
    const longTotal = total - shortVideos.length;
    const popularVideos = isFiltering ? [] : longVideos
        .filter(video => video.featured || video.viewCount > 0)
        .sort((a, b) => Number(b.featured) - Number(a.featured) || b.viewCount - a.viewCount)
        .slice(0, 4);
    // Con pocos tutoriales, "Populares" repetiría exactamente la lista completa.
    const showPopular = popularVideos.length > 0 && longVideos.length > popularVideos.length;

    const renderVideos = (list) => (
        <div className="videoGrid">
            {list.map(video => <Video key={video.id} video={video} onOpen={openTutorial} onShare={shareTutorial} />)}
        </div>
    );

    return (
        <main className="Tutorials">
            <header className="TutorialsHeader">
                <BoldTitle text="Tutoriales" />
                <DescriptionSpan text="Aprende, consulta y resuelve tus dudas con nuestros tutoriales." />
            </header>

            <section className="findC" aria-label="Buscar y filtrar tutoriales">
                <div className="tutorialSearch">
                    <SearchBar placeholder="Buscar tutoriales" value={query} action={setQuery} />
                </div>
                {categories.length > 0 && (
                    <nav className="tagsContainer" aria-label="Categorías de tutoriales">
                        {[{ id: null, name: 'Todo' }, ...categories].map((category) => (
                            <button
                                className={`tutorialTag${selectedCategory === category.id ? ' isSelected' : ''}`}
                                type="button"
                                key={category.id ?? 'all'}
                                aria-pressed={selectedCategory === category.id}
                                onClick={() => setSelectedCategory(category.id)}
                            >
                                <TagIndicator title={category.name} type="category" icon={null} />
                            </button>
                        ))}
                    </nav>
                )}
                {keywords.length > 0 && (
                    <div className="tagsContainer" role="group" aria-label="Palabras clave">
                        {keywords.map(({ keyword }) => (
                            <button
                                className={`tutorialTag${selectedKeywords.includes(keyword) ? ' isSelected' : ''}`}
                                type="button"
                                key={keyword}
                                aria-pressed={selectedKeywords.includes(keyword)}
                                onClick={() => toggleKeyword(keyword)}
                            >
                                <TagIndicator title={`#${keyword}`} type="category" icon={null} />
                            </button>
                        ))}
                    </div>
                )}
            </section>

            <div className="videoGrids" aria-busy={status === 'loading'}>
                {status === 'loading' && <p className="emptyTutorials" role="status">Cargando tutoriales…</p>}

                {status === 'error' && (
                    <div className="emptyTutorials" role="alert">
                        <p>No pudimos cargar los tutoriales. Revisa tu conexión e inténtalo de nuevo.</p>
                        <button className="tutorialAction" type="button" onClick={() => load(0)}>Reintentar</button>
                    </div>
                )}

                {status === 'ready' && !videos.length && (
                    <div className="emptyTutorials" role="status">
                        <p>{isFiltering ? 'No encontramos tutoriales con esos filtros.' : 'Todavía no hay tutoriales disponibles.'}</p>
                        {isFiltering && <button className="tutorialAction" type="button" onClick={clearFilters}>Quitar filtros</button>}
                    </div>
                )}

                {status === 'ready' && videos.length > 0 && (
                    <>
                        {showPopular && (
                            <section className="tutorialSection" aria-labelledby="popularTitle">
                                <div className="tutorialSectionHeading">
                                    <h2 id="popularTitle">Populares</h2>
                                    <span>Destacados y más vistos</span>
                                </div>
                                {renderVideos(popularVideos)}
                            </section>
                        )}

                        {shortVideos.length > 0 && (
                            <section className="tutorialSection shortSection" aria-labelledby="shortTitle">
                                <div className="tutorialSectionHeading">
                                    <h2 id="shortTitle">Videos cortos</h2>
                                    <span>Consejos rápidos para tu día</span>
                                </div>
                                <div className="shortVideoRow">
                                    {shortVideos.map(video => <ShortVideo key={video.id} video={video} onOpen={openTutorial} onShare={shareTutorial} />)}
                                </div>
                            </section>
                        )}

                        {longVideos.length > 0 && (
                            <section className="tutorialSection" aria-labelledby="allTitle">
                                <div className="tutorialSectionHeading">
                                    <h2 id="allTitle">{isFiltering ? 'Resultados' : 'Todos los tutoriales'}</h2>
                                    <span>{longTotal} {longTotal === 1 ? 'tutorial' : 'tutoriales'}</span>
                                </div>
                                {renderVideos(longVideos)}
                            </section>
                        )}

                        {videos.length < total && (
                            <button className="tutorialAction loadMore" type="button" disabled={loadingMore} onClick={() => load(videos.length)}>
                                {loadingMore ? 'Cargando…' : 'Cargar más'}
                            </button>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}
