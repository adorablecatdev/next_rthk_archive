'use client';

import axios from 'axios';
import { Suspense, useEffect, useState } from 'react';
import ProgramItem from '../../components/ProgramItem';
import styles from './style.module.css';
import Loading from '../../components/Loading';
import Navigation from '../../components/Navigation';
import ChannelButton from '../../components/ChannelButton';
import LoadMoreButton from '../../components/LoadMoreButton';
import Error from '../../components/Error';
import { useRouter, useSearchParams } from 'next/navigation';
import { getStorageItem } from '@/app/utilities/LocalStorage';
import { useTheme } from '@/app/utilities/ThemeContext';
import { CHANNELS, getChannelName } from '@/app/utilities/Channels';
import { loadAllPrograms, searchPrograms } from '@/app/utilities/ProgramSearch';
import { isValidChannel } from '@/app/utilities/Routes';
import * as Icon from 'react-bootstrap-icons';

const SelectProgram = ({}) => {
    const router = useRouter();
    const searchParams = useSearchParams();

    const { theme, toggleTheme } = useTheme();
    const [showLoading, set_showLoading] = useState(false);
    const [isFirstLoaded, set_isFirstLoaded] = useState(false);
    const [selectedStation, set_selectedStation] = useState('radio1');
    const [programList, set_programList] = useState([]);
    const [loadSegment, set_loadSegment] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [bookmarks, set_bookmarks] = useState({});

    // search: the full list is fetched once (first time the box is used), then filtered locally
    const [query, set_query] = useState('');
    const [allPrograms, set_allPrograms] = useState(null); // null = not loaded yet
    const [searchState, set_searchState] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'

    const isSearching = query.trim().length > 0;
    const searchResults = isSearching && allPrograms ? searchPrograms(allPrograms, query) : [];

    useEffect(() => {
        initialize();
    }, []);

    async function ensureAllPrograms() {
        if (allPrograms || searchState === 'loading') return;

        set_searchState('loading');
        try {
            set_allPrograms(await loadAllPrograms());
            set_searchState('ready');
        } catch (error) {
            console.error('Failed to load the full program list:', error);
            set_searchState('error');
        }
    }

    function onChangeQuery(value) {
        set_query(value);
        if (value.trim()) ensureAllPrograms();
    }

    async function initialize() {
        // an unknown channel in the link falls back to the first channel
        let new_selectedChannel = searchParams.get('channel');
        if (!isValidChannel(new_selectedChannel)) new_selectedChannel = 'radio1';

        set_selectedStation(new_selectedChannel);

        getProgramList(true, new_selectedChannel);

        const new_bookmarks = await getStorageItem('bookmarks');
        set_bookmarks(new_bookmarks);
    }

    async function getProgramList(reset = false, selectedStation_in) {
        if (showLoading) return;

        set_showLoading(true);
        try {
            const segment = reset ? 1 : loadSegment;

            const rthkUrl = `/api/getProgramList`;

            const result = await axios.post(rthkUrl, {
                channel: selectedStation_in,
                segment: segment,
            });

            if (result?.data?.result) {
                const newPrograms = result.data.result;

                if (!newPrograms || newPrograms.length === 0) {
                    setHasMore(false);
                    return;
                }

                set_programList((prevList) => (reset ? newPrograms : [...prevList, ...newPrograms]));

                set_loadSegment(reset ? 2 : (prev) => prev + 1);
            } else {
                setHasMore(false);
            }
        } catch (e) {
            console.log(e);
            setHasMore(false);
        } finally {
            set_showLoading(false);
            set_isFirstLoaded(true);
        }
    }

    function onClickChannel(channel_in) {
        if (channel_in === selectedStation) return;

        window.scrollTo({ top: 0 });
        set_selectedStation(channel_in);
        getProgramList(true, channel_in);
        set_loadSegment(1);
        setHasMore(true);

        const params = new URLSearchParams(searchParams);
        params.set('channel', channel_in);
        router.replace(`/pages/selectProgram?${params.toString()}`);
    }

    return (
        <>
            <Navigation currentLocation={'selectProgram'} theme={theme} toggleTheme={toggleTheme} />
            <Loading showLoading={showLoading} />

            <main className="app-main">
                <div className="app-pageHead">
                    <h1 className="app-pageTitle">選擇節目</h1>
                </div>

                <div className={styles.tabs}>
                    <div className={styles.searchBox}>
                        <Icon.Search size={16} className={styles.searchIcon} />
                        <input
                            type="search"
                            className={styles.searchInput}
                            value={query}
                            onChange={(e) => onChangeQuery(e.target.value)}
                            onFocus={() => {
                                if (query.trim()) ensureAllPrograms();
                            }}
                            placeholder="搜尋節目或主持人（所有電台）"
                            aria-label="搜尋節目"
                            enterKeyHint="search"
                        />
                        {query && (
                            <button
                                type="button"
                                className={styles.searchClear}
                                onClick={() => onChangeQuery('')}
                                aria-label="清除搜尋"
                            >
                                <Icon.XLg size={12} />
                            </button>
                        )}
                    </div>

                    {!isSearching && (
                        <div className={styles.tabsInner} role="tablist" aria-label="電台">
                            {CHANNELS.map((channel) => (
                                <ChannelButton
                                    key={channel.id}
                                    text={channel.name}
                                    onClick={() => {
                                        onClickChannel(channel.id);
                                    }}
                                    isSelected={selectedStation == channel.id}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {/* SEARCH RESULTS */}
                {isSearching && searchState === 'loading' && (
                    <div className={styles.searchNote}>
                        <span className={styles.searchSpinner} />
                        正在載入全部節目…
                    </div>
                )}

                {isSearching && searchState === 'error' && (
                    <div className={styles.searchNote}>
                        載入節目列表失敗
                        <button type="button" className="ui-btn ui-btn-sm" onClick={ensureAllPrograms}>
                            重試
                        </button>
                    </div>
                )}

                {isSearching && searchState === 'ready' && (
                    <>
                        <div className={styles.searchNote}>找到 {searchResults.length} 個節目</div>

                        {searchResults.length > 0 && (
                            <div className="app-grid app-fadeIn">
                                {searchResults.map((program) => (
                                    <ProgramItem
                                        key={`${program.channel}/${program.folder}`}
                                        program={program}
                                        chip={getChannelName(program.channel)}
                                        bookmarks={bookmarks}
                                        set_bookmarks={set_bookmarks}
                                    />
                                ))}
                            </div>
                        )}

                        {searchResults.length === 0 && <Error text={'找不到相關節目'} />}
                    </>
                )}

                {/* BROWSE BY CHANNEL */}
                {!isSearching && programList.length > 0 && (
                    <div className="app-grid app-fadeIn">
                        {programList.map((program, index) => (
                            <ProgramItem
                                key={`${program?.folder}-${index}`}
                                program={program}
                                chip={program?.latestDate ? `${program.latestDate}` : null}
                                bookmarks={bookmarks}
                                set_bookmarks={set_bookmarks}
                            />
                        ))}
                    </div>
                )}

                {!isSearching && programList.length > 0 && (hasMore || showLoading) && (
                    <div className="app-center">
                        <LoadMoreButton
                            text={showLoading ? '讀取中' : '讀取更多'}
                            onClick={() => {
                                showLoading == false && getProgramList(false, selectedStation);
                            }}
                            isLoading={showLoading}
                        />
                    </div>
                )}

                {!isSearching && isFirstLoaded && !showLoading && programList.length == 0 && (
                    <Error text={'找不到節目'} />
                )}
            </main>
        </>
    );
};

const Com = ({}) => {
    return (
        <Suspense fallback={null}>
            <SelectProgram />
        </Suspense>
    );
};

export default Com;
