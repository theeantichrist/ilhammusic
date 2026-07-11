
const playlist = [
    { title: "De Levensvisie", artist: "Eves Laurent", youtubeId: "XXRSO8eB7WU" },
    { title: "Do U Mind", artist: "Paleface", youtubeId: "8Vl6H122VCE" },
    { title: "One Dance", artist: "Drake", youtubeId: "mym4sKoAnKs" }
];

let currentIndex = 0;

var player = null;
var progressInterval = null;

// === YOUTUBE API KEY ===
function loadYoutubeApiKey() {
    return sessionStorage.getItem('yt_key') || '';
}

function saveYoutubeApiKey(key) {
    const trimmed = (key || '').trim();
    YOUTUBE_API_KEY = trimmed;
    if (trimmed) {
        sessionStorage.setItem('yt_key', trimmed);
    } else {
        sessionStorage.removeItem('yt_key');
    }
    if (ytKeyInput) ytKeyInput.value = '';
    updateApiKeyStatus();
}

function updateApiKeyStatus() {
    if (!keyStatus) return;
    const hasKey = Boolean(YOUTUBE_API_KEY);
    if (hasKey) {
        keyStatus.innerText = 'YouTube API key geladen voor deze sessie.';
        keyStatus.classList.remove('warning');
        if (apiKeyFormRow) apiKeyFormRow.hidden = true;
        if (apiKeySummary) apiKeySummary.hidden = false;
    } else {
        keyStatus.innerText = 'Voer je YouTube API-sleutel in om te kunnen zoeken.';
        keyStatus.classList.add('warning');
        if (apiKeyFormRow) apiKeyFormRow.hidden = false;
        if (apiKeySummary) apiKeySummary.hidden = true;
    }
}

let YOUTUBE_API_KEY = loadYoutubeApiKey();
// =======================

let pendingVideoId = null;
let pendingVideoTitle = null;
let pendingVideoChannel = null;
let searchDebounce = null;
let resultNodes = [];
let focusedResultIndex = -1;
let queue = [];
let searchMode = 'songs';

function loadQueueFromStorage() {
    try {
        const saved = localStorage.getItem('ilham_queue');
        queue = saved ? JSON.parse(saved) : [];
    } catch (err) {
        queue = [];
    }
}

function saveQueueToStorage() {
    try {
        localStorage.setItem('ilham_queue', JSON.stringify(queue));
    } catch (err) {
        console.warn('Could not save queue to localStorage.', err);
    }
}

// HTML Elementen
const playBtn = document.getElementById('play-btn');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const trackName = document.getElementById('track-name');
const artistName = document.getElementById('artist-name');
const progressBar = document.getElementById('progress-bar');
const currentTimeLabel = document.getElementById('current-time');
const durationTimeLabel = document.getElementById('duration-time');
const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');
const filterSongsBtn = document.getElementById('filter-songs-btn');
const filterVideosBtn = document.getElementById('filter-videos-btn');
const queueList = document.getElementById('queue-list');
const clearQueueBtn = document.getElementById('clear-queue-btn');
const ytKeyInput = document.getElementById('yt-key-input');
const saveKeyBtn = document.getElementById('save-key-btn');
const editKeyBtn = document.getElementById('edit-key-btn');
const apiKeyPanel = document.getElementById('api-key-panel');
const apiKeyFormRow = document.getElementById('api-key-form-row');
const apiKeySummary = document.getElementById('api-key-summary');
const keyStatus = document.getElementById('key-status');

const isDevEnvironment = ['localhost', '127.0.0.1'].includes(window.location.hostname) || window.location.protocol === 'file:' || window.location.search.includes('dev=true');

// Accessibility: mark results container as a listbox for assistive tech
if (searchResults) {
    searchResults.setAttribute('role', 'listbox');
    searchResults.setAttribute('aria-label', 'Zoekresultaten');
}

loadQueueFromStorage();
renderQueue();
if (!isDevEnvironment && apiKeyPanel) {
    apiKeyPanel.hidden = true;
}
if (ytKeyInput) ytKeyInput.value = YOUTUBE_API_KEY;
updateApiKeyStatus();

function onYouTubeIframeAPIReady() {
    const origin = window.location.protocol === 'file:' ? 'http://localhost:8000' : window.location.origin;
    player = new YT.Player('youtube-player', {
        height: '300',
        width: '100%',
        videoId: playlist[currentIndex].youtubeId,
        playerVars: {
            origin,
            playsinline: 1,
            rel: 0,
            modestbranding: 1
        },
        events: {
            'onReady': onPlayerReady,
            'onStateChange': onPlayerStateChange,
            'onError': (event) => console.error('YouTube player error', event.data)
        }
    });
    window.player = player;
}
window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

function onPlayerReady(event) {
    updateScreenText();
    tryLoadPending();
}

function updateScreenText() {
    const track = playlist[currentIndex];
    trackName.innerText = track.title;
    artistName.innerText = track.artist;
}

function renderQueue() {
    if (!queueList) return;
    if (queue.length === 0) {
        queueList.innerHTML = 'Queue is leeg';
        return;
    }

    queueList.innerHTML = queue.map((item, index) => {
        return `
            <div class="queue-item">
                <span class="queue-item-text">${item.title} — ${item.artist}</span>
                <button type="button" class="remove-queue-btn" data-index="${index}" aria-label="Remove from queue">✕</button>
            </div>
        `;
    }).join('');

    queueList.querySelectorAll('.remove-queue-btn').forEach((button) => {
        button.addEventListener('click', (e) => {
            const index = Number(button.dataset.index);
            removeQueueItem(index);
        });
    });
}

function addToQueue(item) {
    queue.push(item);
    renderQueue();
    saveQueueToStorage();
}

function removeQueueItem(index) {
    if (index >= 0 && index < queue.length) {
        queue.splice(index, 1);
        renderQueue();
        saveQueueToStorage();
    }
}

function clearQueue() {
    queue = [];
    renderQueue();
    saveQueueToStorage();
}

function playVideo(videoId, title, channel, fromQueue = false) {
    if (!player || typeof player.loadVideoById !== 'function') {
        pendingVideoId = videoId;
        pendingVideoTitle = title;
        pendingVideoChannel = channel;
        return;
    }

    try {
        player.loadVideoById({ videoId });
        player.playVideo();
        trackName.innerText = title;
        artistName.innerText = channel;
        playBtn.innerText = 'PAUSE';
        if (!fromQueue) {
            const playlistIndex = playlist.findIndex((track) => track.youtubeId === videoId);
            if (playlistIndex !== -1) currentIndex = playlistIndex;
        }
    } catch (err) {
        console.error('Error loading video:', err);
    }
}

playBtn.addEventListener('click', () => {
    if (!player || typeof player.getPlayerState !== 'function') return;

    const playerState = player.getPlayerState();
    if (playerState === YT.PlayerState.PLAYING) {
        player.pauseVideo();
        playBtn.innerText = 'PLAY';
    } else {
        player.playVideo();
        playBtn.innerText = 'PAUSE';
    }
});

// Skip naar Volgende
nextBtn.addEventListener('click', () => {
    if (queue.length > 0) {
        playQueueNext();
        return;
    }
    currentIndex = (currentIndex + 1) % playlist.length;
    playTrack(currentIndex);
});

// Skip naar Vorige
prevBtn.addEventListener('click', () => {
    currentIndex = (currentIndex - 1 + playlist.length) % playlist.length;
    playTrack(currentIndex);
});

function playTrack(index) {
    currentIndex = index;
    updateScreenText();
    const track = playlist[index];
    playVideo(track.youtubeId, track.title, track.artist);
}

function playQueueNext() {
    if (queue.length === 0) return;
    const nextTrack = queue.shift();
    renderQueue();
    saveQueueToStorage();
    loadAndPlayVideo(nextTrack.youtubeId, nextTrack.title, nextTrack.artist);
}

function loadAndPlayVideo(videoId, title, channel) {
    if (!player || typeof player.loadVideoById !== 'function') {
        pendingVideoId = videoId;
        pendingVideoTitle = title;
        pendingVideoChannel = channel;
        return;
    }

    try {
        player.loadVideoById({ videoId });
        player.playVideo();
        trackName.innerText = title;
        artistName.innerText = channel;
        playBtn.innerText = 'PAUSE';
    } catch (err) {
        console.error('Error loading video:', err);
    }
}

// Regelt de tijd en de scrollbar
function onPlayerStateChange(event) {
    if (event.data === YT.PlayerState.PLAYING) {
        playBtn.innerText = 'PAUSE';
        // Start een timer om elke seconde de scrollbar te updaten
        progressInterval = setInterval(() => {
            const currentTime = player.getCurrentTime();
            const duration = player.getDuration();
            
            if (duration > 0) {
                progressBar.value = (currentTime / duration) * 100;
                currentTimeLabel.innerText = formatTime(currentTime);
                durationTimeLabel.innerText = formatTime(duration);
            }
        }, 1000);
    } else {
        clearInterval(progressInterval);
        if (event.data === YT.PlayerState.PLAYING) {
            playBtn.innerText = 'PAUSE';
        } else if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.CUED) {
            playBtn.innerText = 'PLAY';
        } else if (event.data === YT.PlayerState.ENDED) {
            playBtn.innerText = 'PLAY';
            playQueueNext();
        }
    }
}

// Zorg dat je zelf door het YouTube nummer heen kunt spoelen
progressBar.addEventListener('input', () => {
    const duration = player.getDuration();
    const seekTime = (progressBar.value / 100) * duration;
    player.seekTo(seekTime, true);
});

// Tijd omrekenen naar minuten:seconden
function formatTime(time) {
    let mins = Math.floor(time / 60);
    let secs = Math.floor(time % 60);
    if (secs < 10) secs = "0" + secs;
    return `${mins}:${secs}`;
}

// Zoekbalk logica — client-side YouTube Data API search (debounced)
searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim();
    // clear previous results
    searchResults.innerHTML = '';

    if (!YOUTUBE_API_KEY) {
        const msg = document.createElement('div');
        msg.className = 'result-item';
        msg.innerText = 'Voer eerst een geldige YouTube API-sleutel in.';
        searchResults.appendChild(msg);
        return;
    }
    if (query === '') return;

    // debounce to avoid too many requests
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(async () => {
        // show loading indicator
        searchResults.innerHTML = '';
        const loading = document.createElement('div');
        loading.className = 'result-item';
        loading.setAttribute('aria-live', 'polite');
        loading.innerText = 'Zoeken...';
        searchResults.appendChild(loading);
        try {
            let url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=none&maxResults=10&q=${encodeURIComponent(query)}&key=${YOUTUBE_API_KEY}`;
            if (searchMode === 'videos') {
                url += '&videoCategoryId=10';
            }
            const res = await fetch(url);
            if (!res.ok) throw new Error('YouTube search failed');
            const data = await res.json();
            // clear loading and previous results
            searchResults.innerHTML = '';

            if (!data.items || data.items.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'result-item';
                empty.innerText = 'Geen resultaten';
                searchResults.appendChild(empty);
                return;
            }

            // remove any previous pending focus state
            resultNodes = [];
            focusedResultIndex = -1;

            data.items.forEach((item) => {
                const videoId = item.id.videoId;
                const title = item.snippet.title;
                const channel = item.snippet.channelTitle;

                    const div = document.createElement('div');
                div.classList.add('result-item');
                div.setAttribute('role', 'option');
                div.setAttribute('tabindex', '0');
                div.dataset.videoId = videoId;

                const titleSpan = document.createElement('span');
                titleSpan.className = 'result-text';
                titleSpan.innerText = `${title} — ${channel}`;

                const queueButton = document.createElement('button');
                queueButton.type = 'button';
                queueButton.className = 'queue-add-btn';
                queueButton.innerText = 'Voeg toe';
                queueButton.addEventListener('click', (e) => {
                    e.stopPropagation();
                    addToQueue({ title, artist: channel, youtubeId: videoId });
                });

                const selectVideo = () => {
                    loadAndPlayVideo(videoId, title, channel);
                    if (player && typeof player.loadVideoById === 'function') {
                        searchResults.innerHTML = '';
                        searchInput.value = '';
                    }
                };

                div.addEventListener('click', selectVideo);
                div.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectVideo();
                    }
                });

                div.appendChild(titleSpan);
                div.appendChild(queueButton);
                searchResults.appendChild(div);
                resultNodes.push(div);
            });

            // allow keyboard navigation: ArrowDown focuses first result
            // focus remains on input until user presses ArrowDown
            // (handlers below manage navigation)
        } catch (err) {
            const msg = document.createElement('div');
            msg.className = 'result-item';
            msg.innerText = 'FOUT: kon zoeken op YouTube';
            searchResults.appendChild(msg);
            console.error(err);
        }
    }, 300);
});

// If a video was selected before player ready, load it when ready
function tryLoadPending() {
    if (pendingVideoId && player && typeof player.loadVideoById === 'function') {
        player.loadVideoById({ videoId: pendingVideoId });
        player.playVideo();
        if (pendingVideoTitle) trackName.innerText = pendingVideoTitle;
        if (pendingVideoChannel) artistName.innerText = pendingVideoChannel;
        playBtn.innerText = 'PAUSE';
        pendingVideoId = pendingVideoTitle = pendingVideoChannel = null;
    }
}

function showFileProtocolWarning() {
    if (window.location.protocol === 'file:') {
        document.getElementById('server-warning')?.removeAttribute('hidden');
    }
}

function createPlayerIfApiLoaded() {
    if (!player && window.YT && window.YT.loaded === 1 && typeof onYouTubeIframeAPIReady === 'function') {
        onYouTubeIframeAPIReady();
    }
}

if (filterSongsBtn) {
    filterSongsBtn.addEventListener('click', () => {
        searchMode = 'songs';
        filterSongsBtn.classList.add('active');
        filterVideosBtn.classList.remove('active');
        searchInput.placeholder = 'Zoek op nummer of artiest...';
    });
}
if (filterVideosBtn) {
    filterVideosBtn.addEventListener('click', () => {
        searchMode = 'videos';
        filterVideosBtn.classList.add('active');
        filterSongsBtn.classList.remove('active');
        searchInput.placeholder = 'Zoek op muziekvideo of artiest...';
    });
}
if (clearQueueBtn) {
    clearQueueBtn.addEventListener('click', clearQueue);
}
if (saveKeyBtn) {
    saveKeyBtn.addEventListener('click', () => {
        if (!ytKeyInput) return;
        saveYoutubeApiKey(ytKeyInput.value || '');
    });
}
if (editKeyBtn) {
    editKeyBtn.addEventListener('click', () => {
        if (apiKeyFormRow) apiKeyFormRow.hidden = false;
        if (apiKeySummary) apiKeySummary.hidden = true;
        if (ytKeyInput) {
            ytKeyInput.value = '';
            ytKeyInput.focus();
        }
    });
}

window.addEventListener('beforeunload', () => {
    sessionStorage.removeItem('yt_key');
});

createPlayerIfApiLoaded();
document.addEventListener('DOMContentLoaded', () => {
    showFileProtocolWarning();
    createPlayerIfApiLoaded();
});
window.addEventListener('load', () => {
    showFileProtocolWarning();
    createPlayerIfApiLoaded();
});

const playerInitInterval = setInterval(() => {
    if (player) {
        clearInterval(playerInitInterval);
        return;
    }
    if (window.YT && window.YT.loaded === 1 && typeof onYouTubeIframeAPIReady === 'function') {
        onYouTubeIframeAPIReady();
        clearInterval(playerInitInterval);
    }
}, 250);

// Keyboard navigation for results
searchInput.addEventListener('keydown', (e) => {
    if (!resultNodes || resultNodes.length === 0) return;
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusedResultIndex = 0;
        updateResultFocus();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusedResultIndex = resultNodes.length - 1;
        updateResultFocus();
    }
});

document.addEventListener('keydown', (e) => {
    if (!resultNodes || resultNodes.length === 0) return;
    if (e.key === 'ArrowDown') {
        if (document.activeElement === searchInput || focusedResultIndex === -1) return;
        e.preventDefault();
        focusedResultIndex = Math.min(resultNodes.length - 1, focusedResultIndex + 1);
        updateResultFocus();
    } else if (e.key === 'ArrowUp') {
        if (document.activeElement === searchInput && focusedResultIndex === -1) return;
        e.preventDefault();
        focusedResultIndex = Math.max(0, focusedResultIndex - 1);
        updateResultFocus();
    } else if (e.key === 'Escape') {
        // close results
        searchResults.innerHTML = '';
        resultNodes = [];
        focusedResultIndex = -1;
    }
});

function updateResultFocus() {
    resultNodes.forEach((node, i) => {
        const selected = i === focusedResultIndex;
        node.setAttribute('aria-selected', selected ? 'true' : 'false');
        if (selected) {
            node.focus();
        }
    });
}

// Close results when clicking outside
document.addEventListener('click', (e) => {
    const container = document.querySelector('.search-container');
    if (!container) return;
    if (!container.contains(e.target)) {
        searchResults.innerHTML = '';
        resultNodes = [];
        focusedResultIndex = -1;
    }
});