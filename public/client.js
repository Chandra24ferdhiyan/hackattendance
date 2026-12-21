(() => {
  const $ = (sel) => document.querySelector(sel);
  const STORAGE_KEY = 'aku_uty_courses_v1';

  let courses = loadLocalCourses();
  let activeSession = null;
  let activeMode = 'session';

  function loadLocalCourses() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLocalCourses() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(courses));
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }

  function upsertLocalCourse(name, code, meetingNo) {
    const cleanName = String(name || '').trim();
    const cleanCode = String(code || '').trim();
    if (!cleanName || !cleanCode) return;

    const existing = courses.find(
      (c) => c.code === cleanCode || c.name.toLowerCase() === cleanName.toLowerCase()
    );
    const nextMeeting = Math.min(14, Math.max(Number(meetingNo) + 1 || 1, 1));

    if (existing) {
      existing.name = cleanName;
      existing.code = cleanCode;
      existing.nextMeetingNo = Math.min(14, Math.max(existing.nextMeetingNo || 1, nextMeeting));
    } else {
      courses.unshift({
        name: cleanName,
        code: cleanCode,
        nextMeetingNo: nextMeeting,
      });
    }
    saveLocalCourses();
    renderSuggestions();
  }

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
    return courses.find((c) => c.name.toLowerCase() === target);
  }

  function setMeetingDropdownOpen(open) {
    const combo = $('#meetingCombo');
    const menu = $('#meetingDropdown');
    const btn = $('#meetingDropdownBtn');
    if (!combo || !menu || !btn) return;
    combo.classList.toggle('open', open);
    menu.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderMeetingOptions() {
    const menu = $('#meetingDropdown');
    if (!menu) return;
    const currentVal = Number($('#meetingInput')?.value) || 1;
    const items = [];
    for (let i = 1; i <= 14; i++) {
      const isActive = i === currentVal;
      items.push(`
        <div class="course-dropdown-item${isActive ? ' active' : ''}" data-meeting-val="${i}" role="option" aria-selected="${isActive ? 'true' : 'false'}">
          <span class="course-dropdown-name">Pertemuan ${i}</span>
        </div>`);
    }
    menu.innerHTML = items.join('');
    menu.querySelectorAll('[data-meeting-val]').forEach((el) => {
      el.onclick = () => {
        $('#meetingInput').value = el.dataset.meetingVal;
        setMeetingDropdownOpen(false);
        renderMeetingOptions();
      };
    });
  }

  function setDropdownOpen(open) {
    const combo = $('#courseCombo');
    const menu = $('#courseDropdown');
    const btn = $('#courseDropdownBtn');
    if (!combo || !menu || !btn) return;
    combo.classList.toggle('open', open);
    menu.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setMeetingDropdownOpen(false);
  }

  function fillCourseForm(course) {
    if (!course) return;
    $('#courseInput').value = course.name;
    $('#courseCodeInput').value = course.code;
    $('#meetingInput').value = Math.min(14, Math.max(1, Number(course.nextMeetingNo) || 1));
    setDropdownOpen(false);
    renderSuggestions();
    renderMeetingOptions();
  }

  function renderSuggestions() {
    const menu = $('#courseDropdown');
    if (!menu) return;
    if (courses.length === 0) {
      menu.innerHTML = `<div class="course-dropdown-empty">Belum ada mata kuliah tersimpan.</div>`;
      return;
    }

    const currentName = ($('#courseInput')?.value || '').trim().toLowerCase();
    menu.innerHTML = courses
      .map((c, idx) => {
        const isActive = currentName && c.name.toLowerCase() === currentName;
        return `
          <div class="course-dropdown-item${isActive ? ' active' : ''}" data-select-idx="${idx}" role="option" aria-selected="${isActive ? 'true' : 'false'}">
            <span class="course-dropdown-name">${esc(c.name)}</span>
            <span class="course-dropdown-meta">${esc(c.code)}</span>
            <button type="button" class="course-dropdown-del" data-del-idx="${idx}" title="Hapus mata kuliah" aria-label="Hapus ${esc(c.name)}">&times;</button>
          </div>`;
      })
      .join('');

    menu.querySelectorAll('[data-select-idx]').forEach((el) => {
      const idx = Number(el.dataset.selectIdx);
      el.onclick = (e) => {
        if (e.target.closest('[data-del-idx]')) return;
        fillCourseForm(courses[idx]);
      };
    });

    menu.querySelectorAll('[data-del-idx]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.delIdx);
        courses.splice(idx, 1);
        saveLocalCourses();
        renderSuggestions();
      };
    });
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
    const s = activeSession;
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
          <p>Pilih UTY.</p>
        </div>`;
      return;
    }

    const qrUrl = s.qrDataUrl || `/api/generator/${encodeURIComponent(s.id)}/qr?t=${Date.now()}`;
    const isPng = String(qrUrl).startsWith('data:image/png');
    const ext = isPng ? 'png' : 'svg';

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
        <a class="btn btn-glass" href="${qrUrl}" download="qr-${esc(s.courseCode || 'mk')}-p${s.meetingNo}.${ext}">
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

  function normalizeQrInput(raw) {
    const trimmed = String(raw || '').trim();
    if (trimmed.startsWith('U2FsdGVkX1')) {
      return trimmed.replace(/\s+/g, '');
    }
    return trimmed;
  }

  $('#courseDropdownBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !$('#courseDropdown').classList.contains('hidden');
    renderSuggestions();
    setDropdownOpen(!isOpen);
  });

  const toggleMeetingDropdown = (e) => {
    e.stopPropagation();
    const isOpen = !$('#meetingDropdown').classList.contains('hidden');
    renderMeetingOptions();
    if (!isOpen) setDropdownOpen(false);
    setMeetingDropdownOpen(!isOpen);
  };
  $('#meetingDropdownBtn').addEventListener('click', toggleMeetingDropdown);
  $('#meetingInput').addEventListener('click', toggleMeetingDropdown);

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#courseCombo')) {
      setDropdownOpen(false);
    }
    if (!e.target.closest('#meetingCombo')) {
      setMeetingDropdownOpen(false);
    }
  });

  $('#courseInput').addEventListener('input', (e) => {
    const matched = matchCourseByName(e.target.value);
    if (matched) {
      $('#courseCodeInput').value = matched.code;
      $('#meetingInput').value = Math.min(14, Math.max(1, Number(matched.nextMeetingNo) || 1));
      renderMeetingOptions();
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

    btn.disabled = true;
    btn.textContent = 'Membuat QR...';
    try {
      const res = await api('/api/generator/create', {
        method: 'POST',
        body: JSON.stringify({
          courseCode,
          courseName: rawCourse,
          meetingNo,
          date: today,
          startTime: '00:00',
          endTime: '23:59',
        }),
      });
      upsertLocalCourse(rawCourse, courseCode, meetingNo);
      activeSession = res.session;
      renderActiveQr();
      $('#meetingInput').value = Math.min(14, meetingNo + 1);
      renderMeetingOptions();
      toast(`QR Pertemuan ${meetingNo} berhasil dibuat!`, 'success');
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
    const qrText = normalizeQrInput($('#customQrTextInput').value);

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
      upsertLocalCourse(courseName, res.session.courseCode, res.session.meetingNo);
      const saved = matchCourseByName(courseName) || {
        name: courseName,
        code: res.session.courseCode,
        nextMeetingNo: Number(res.session.meetingNo) + 1,
      };
      fillCourseForm(saved);
      activeSession = { ...res.session, courseName };
      $('#customQrTextInput').value = '';
      renderActiveQr();
      toast(`${courseName} (P${res.session.meetingNo}) siap & otomatis masuk daftar matkul!`, 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tambahkan ke Presensi & QR';
    }
  };

  renderSuggestions();
  renderMeetingOptions();
  renderActiveQr();
})();
