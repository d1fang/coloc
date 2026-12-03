const root = new URL('.', import.meta.url);
const worker = 'https://coloc-annotator.d1fang.workers.dev';
const status = document.querySelector('#status');
const grid = document.querySelector('#grid');
const title = document.querySelector('#title');
const back = document.querySelector('#back');
const viewer = document.querySelector('#viewer');
const videos = ['leader', 'helper'].map(role => document.getElementById(role));
const play = document.querySelector('#play');
const timeline = document.querySelector('#timeline');
const time = document.querySelector('#time');
const copy = document.querySelector('#copy');
let playing = false;
let generation = 0;
let duration = 0;

function formatTime(seconds) {
  const value = Math.floor(seconds);
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
function videoUrl(id, role) {
  return `${worker}/dataset/${encodeURIComponent(id)}/full/${role}_masked.mp4`;
}
function setPlayIcon(active) {
  const label = active ? 'Pause' : 'Play';
  play.setAttribute('aria-label', label);
  play.title = label;
  play.querySelector('use').setAttribute('href', active ? '#icon-pause' : '#icon-play');
}
function pause() {
  playing = false;
  generation++;
  videos.forEach(video => video.pause());
  setPlayIcon(false);
}
function updateTime() {
  timeline.value = videos[0].currentTime;
  time.textContent = `${formatTime(videos[0].currentTime)} / ${formatTime(duration)}`;
}
async function start() {
  const current = ++generation;
  playing = true;
  if (Math.abs(videos[1].currentTime - videos[0].currentTime) > 0.15) videos[1].currentTime = videos[0].currentTime;
  try {
    await Promise.all(videos.map(video => video.play()));
    if (current !== generation) {
      if (!playing) videos.forEach(video => video.pause());
      return;
    }
    setPlayIcon(true);
    status.textContent = '';
  } catch (error) {
    if (current !== generation || (error.name === 'AbortError' && playing)) return;
    pause();
    status.textContent = 'Playback failed. Check the connection and try again.';
  }
}
play.addEventListener('click', () => playing ? pause() : start());
timeline.addEventListener('input', () => {
  const resume = playing;
  pause();
  videos.forEach(video => { video.currentTime = Number(timeline.value); });
  updateTime();
  if (resume) start();
});
videos.forEach(video => {
  video.addEventListener('loadedmetadata', () => {
    if (!videos.every(item => Number.isFinite(item.duration))) return;
    duration = Math.min(...videos.map(item => item.duration));
    document.querySelector('#duration-value').textContent = Number(duration.toFixed(2));
    document.querySelector('#width-value').textContent = videos[0].videoWidth;
    document.querySelector('#height-value').textContent = videos[0].videoHeight;
    timeline.max = duration;
    timeline.disabled = play.disabled = false;
    status.textContent = '';
    updateTime();
  });
  video.addEventListener('ended', pause);
  video.addEventListener('error', () => {
    pause();
    play.disabled = timeline.disabled = true;
    status.textContent = 'Video unavailable. Please try again later.';
  });
  video.addEventListener('waiting', () => {
    if (!playing) return;
    videos.forEach(item => item.pause());
    status.textContent = 'Buffering…';
  });
  video.addEventListener('canplay', () => {
    if (playing && videos.every(item => item.readyState >= 3) && videos.some(item => item.paused)) start();
  });
});
videos[0].addEventListener('timeupdate', () => {
  updateTime();
  if (playing && videos.every(video => video.readyState >= 3) && Math.abs(videos[1].currentTime - videos[0].currentTime) > 0.15) {
    videos[1].currentTime = videos[0].currentTime;
  }
  if (playing && videos[0].currentTime >= duration) pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    grid.querySelectorAll('video').forEach(video => video.pause());
  }
});

function showGrid(recordings) {
  for (const recording of recordings) {
    const card = document.createElement('a');
    card.className = 'recording-card';
    card.href = new URL(`${encodeURIComponent(recording.id)}/`, root);
    const heading = document.createElement('div');
    heading.className = 'card-heading';
    const name = document.createElement('h2');
    name.textContent = recording.id;
    heading.append(name);
    const pair = document.createElement('div');
    pair.className = 'thumbnail-pair';
    const video = document.createElement('video');
    video.muted = video.loop = video.playsInline = true;
    video.preload = 'none';
    video.poster = new URL(`previews/${recording.id}.webp`, root);
    video.setAttribute('aria-label', 'Leader on the left; helper on the right');
    pair.append(video);
    const preview = () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (!video.src) video.src = new URL(`previews/${recording.id}.mp4`, root);
      video.play().catch(() => {});
    };
    const stop = () => video.pause();
    card.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') preview(); });
    card.addEventListener('pointerleave', stop);
    card.addEventListener('focus', preview);
    card.addEventListener('blur', stop);
    const metadata = document.createElement('p');
    const label = document.createElement('span');
    label.textContent = 'Duration:';
    const value = document.createElement('span');
    value.textContent = formatTime(recording.duration);
    metadata.append(label, value);
    card.append(heading, pair, metadata);
    grid.append(card);
  }
}

async function init() {
  back.href = root;
  document.querySelector('.project-title').href = new URL('../', root);
  const response = await fetch(new URL('recordings.json', root));
  if (!response.ok) throw new Error('Could not load recordings.');
  const recordings = await response.json();
  const id = decodeURIComponent(location.pathname.slice(root.pathname.length).replace(/\/$/, ''));
  status.textContent = '';
  if (!id || id === 'index.html') {
    showGrid(recordings);
    return;
  }
  const recording = recordings.find(item => item.id === id);
  if (!recording) throw new Error('Recording not found.');
  back.hidden = false;
  title.textContent = recording.id;
  document.querySelector('#duration-value').textContent = recording.duration;
  document.title = `${recording.id} · CoLoc`;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(recording.id);
      copy.dataset.tooltip = 'Copied';
      copy.setAttribute('aria-label', 'Recording ID copied');
      setTimeout(() => {
        copy.dataset.tooltip = 'Copy ID';
        copy.setAttribute('aria-label', 'Copy recording ID');
      }, 1600);
    } catch {
      status.textContent = 'Could not copy the ID. Select the recording ID to copy it.';
    }
  });
  grid.hidden = true;
  viewer.hidden = false;
  document.querySelector('main').classList.add('recording-view');
  document.querySelector('#properties-title').hidden = false;
  status.textContent = 'Loading videos…';
  videos.forEach((video, index) => { video.src = videoUrl(id, index === 0 ? 'leader' : 'helper'); });
}
init().catch(error => { status.textContent = error.message; });
