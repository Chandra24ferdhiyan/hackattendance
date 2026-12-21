(() => {
  const $ = (sel) => document.querySelector(sel);

  let courses = [];
  let sessions = [];
  let activeSessionId = null;
  let activeMode = 'session';

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toastRoot').appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  function copyText(text, label = 'Teks') {
    const done = () => toast(`${label} disalin!`, 'success');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    cb();
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`);
    return data;
  }

  function matchCourseByName(name) {
    const target = String(name || '').trim().toLowerCase();
    return courses.find(
      (c) =>
        c.name.toLowerCase() === target ||
        `${c.name}${c.className ? ` (${c.className})` : ''}`.toLowerCase() === target
    );
  }

  function renderSuggestions() {
    $('#courseSuggestions').innerHTML = courses
      .map((c) => {
        const label = `${c.name}${c.className ? ` (${c.className})` : ''}`;
        return `<option value="${esc(label)}"></option>`;
      })
      .join('');
  }

  function setMode(mode) {
    activeMode = mode;
    document.querySelectorAll('.mode-tab').forEach((tab) => {
      const isActive = tab.dataset.mode === mode;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    $('#sessionFormWrap').classList.toggle('hidden', mode !== 'session');
    $('#customFormWrap').classList.toggle('hidden', mode !== 'custom');
    renderActiveQr();
  }

  function renderActiveQr() {
    const panel = $('#qrPanel');
    const s = sessions.find((item) => item.id === activeSessionId);
    if (!s) {
      panel.innerHTML = `
        <div class="empty-state">
          <div class="empty-reticle" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
              <path d="M14 14h3v3h-3z"></path>
              <path d="M20 14v3"></path>
              <path d="M14 20h6"></path>
            </svg>
          </div>
          <p>Pilih mata kuliah dan buat presensi untuk menampilkan QR Code.</p>
        </div>`;
      return;
    }

    const qrUrl = s.qrDataUrl || `/api/generator/${encodeURIComponent(s.id)}/qr?t=${Date.now()}`;
    const downloadUrl = s.qrSvgDataUrl || qrUrl;

    panel.innerHTML = `
      <div class="qr-course-name">${esc(s.courseName)}</div>
      <div class="qr-meeting-pill">Pertemuan Ke-${s.meetingNo}</div>
      <div class="qr-mat">
        <img src="${qrUrl}" alt="QR Code Presensi" />
      </div>
      <div class="qr-actions">
        <button type="button" class="btn btn-glass" id="copyQrTextBtn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span>Salin Teks Kode</span>
        </button>
        <a class="btn btn-glass" href="${downloadUrl}" download="qr-${esc(s.courseCode || 'mk')}-p${s.meetingNo}.svg">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          <span>Download QR</span>
        </a>
      </div>
    `;

    $('#copyQrTextBtn').onclick = () => copyText(s.payload, 'Teks kode QR');
  }

  async function loadState() {
    const prevActive = sessions.find((s) => s.id === activeSessionId);
    const data = await api('/api/generator/state');
    courses = data.courses;
    sessions = data.sessions;
    if (prevActive) {
      const idx = sessions.findIndex((s) => s.id === prevActive.id);
      if (idx === -1) {
        sessions.unshift(prevActive);
      } else if (prevActive.qrDataUrl && !sessions[idx].qrDataUrl) {
        sessions[idx] = {
          ...sessions[idx],
          qrDataUrl: prevActive.qrDataUrl,
          qrSvgDataUrl: prevActive.qrSvgDataUrl,
        };
      }
    }
    renderSuggestions();
    renderActiveQr();
  }

  $('#courseInput').addEventListener('input', (e) => {
    const matched = matchCourseByName(e.target.value);
    if (matched) {
      $('#courseCodeInput').value = matched.code;
      $('#meetingInput').value = matched.nextMeetingNo;
    }
  });

  $('#genForm').onsubmit = async (e) => {
    e.preventDefault();
    const errBox = $('#genError');
    errBox.classList.add('hidden');
    const btn = $('#genSubmitBtn');
    const rawCourse = $('#courseInput').value.trim();
    const courseCode = $('#courseCodeInput').value.trim();
    const meetingNo = Number($('#meetingInput').value);
    const today = todayISO();

    if (!rawCourse) {
      errBox.textContent = 'Silakan pilih atau ketik nama mata kuliah.';
      errBox.classList.remove('hidden');
      return;
    }

    const matched = matchCourseByName(rawCourse);
    const useMatched = matched && matched.code === courseCode;
    btn.disabled = true;
    btn.textContent = 'Membuat QR...';
    try {
      const res = await api('/api/generator/create', {
        method: 'POST',
        body: JSON.stringify({
          courseId: useMatched ? matched.id : '',
          courseCode,
          courseName: useMatched ? matched.name : rawCourse,
          meetingNo,
          date: today,
          startTime: '00:00',
          endTime: '23:59',
        }),
      });
      sessions = [res.session, ...sessions.filter((s) => s.id !== res.session.id)];
      activeSessionId = res.session.id;
      renderActiveQr();
      $('#meetingInput').value = meetingNo + 1;
      toast(`QR Pertemuan ${meetingNo} berhasil dibuat!`, 'success');
      loadState().catch(() => {});
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Generate Presensi & QR';
    }
  };

  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.onclick = () => setMode(tab.dataset.mode);
  });

  $('#customForm').onsubmit = async (e) => {
    e.preventDefault();
    const errBox = $('#customError');
    errBox.classList.add('hidden');
    const btn = $('#customSubmitBtn');
    const courseName = $('#customCourseNameInput').value.trim();
    const qrText = $('#customQrTextInput').value.trim();

    if (!courseName || !qrText) {
      errBox.textContent = 'Nama mata kuliah dan teks kode QR wajib diisi.';
      errBox.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Menambahkan...';
    try {
      const res = await api('/api/generator/custom', {
        method: 'POST',
        body: JSON.stringify({ courseName, qrText }),
      });
      sessions = [res.session, ...sessions.filter((s) => s.id !== res.session.id)];
      activeSessionId = res.session.id;
      $('#customQrTextInput').value = '';
      renderActiveQr();
      toast(`${res.session.courseName} (P${res.session.meetingNo}) ditambahkan ke presensi!`, 'success');
      loadState().catch(() => {});
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tambahkan ke Presensi & QR';
    }
  };

  loadState(true).catch((err) => {
    $('#genError').textContent = err.message;
    $('#genError').classList.remove('hidden');
  });
})();
