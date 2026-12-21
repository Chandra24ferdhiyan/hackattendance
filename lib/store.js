const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SEED_STORE_PATH = path.join(DATA_DIR, 'store.json');
const STORE_PATH = process.env.VERCEL ? path.join('/tmp', 'presensi-store.json') : SEED_STORE_PATH;

function hashPassword(password, salt) {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return `${actualSalt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function genId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function genCode(length = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base, delta) {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

function getDayNameID(date) {
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return days[date.getDay()];
}

function buildSeedData() {
  const today = new Date();
  const todayISO = formatDateISO(today);
  const todayDay = getDayNameID(today);

  const lecturerId = 'dsn_01';
  const courses = [
    {
      id: 'mk_pweb_a',
      code: 'INF2401',
      name: 'Pemrograman Web Lanjut',
      className: 'A',
      sks: 3,
      semester: 'Ganjil 2026/2027',
      day: todayDay,
      startTime: '08:00',
      endTime: '10:30',
      room: 'Lab Komputer D.201',
      program: 'S1 Informatika',
      lecturerId,
    },
    {
      id: 'mk_bd_b',
      code: 'INF2405',
      name: 'Basis Data Terdistribusi',
      className: 'B',
      sks: 3,
      semester: 'Ganjil 2026/2027',
      day: 'Selasa',
      startTime: '10:45',
      endTime: '13:15',
      room: 'Gedung A.304',
      program: 'S1 Informatika',
      lecturerId,
    },
    {
      id: 'mk_rpl_c',
      code: 'INF2412',
      name: 'Rekayasa Perangkat Lunak',
      className: 'C',
      sks: 2,
      semester: 'Ganjil 2026/2027',
      day: 'Kamis',
      startTime: '13:30',
      endTime: '15:10',
      room: 'Gedung B.208',
      program: 'S1 Informatika',
      lecturerId,
    },
  ];

  const baseStudentsA = [
    ['5220411001', 'Adi Pratama Putra'],
    ['5220411002', 'Bima Arya Wijaya'],
    ['5220411003', 'Citra Dewi Lestari'],
    ['5220411004', 'Dimas Wahyu Nugroho'],
    ['5220411005', 'Eka Putri Ramadhani'],
    ['5220411006', 'Fajar Siddiq Hidayat'],
    ['5220411007', 'Gita Maharani'],
    ['5220411008', 'Hendra Kusuma'],
    ['5220411009', 'Intan Permata Sari'],
    ['5220411010', 'Joko Susilo'],
  ];

  const baseStudentsB = [
    ['5220411011', 'Karina Azzahra'],
    ['5220411012', 'Lukman Hakim'],
    ['5220411013', 'Maya Kartika'],
    ['5220411014', 'Naufal Rafi Pratama'],
    ['5220411015', 'Olivia Natasya'],
    ['5220411016', 'Panji Gumilang'],
    ['5220411017', 'Qori Aulia Rahman'],
    ['5220411018', 'Rizky Maulana'],
  ];

  const baseStudentsC = [
    ['5220411019', 'Salsa Bella Puspita'],
    ['5220411020', 'Taufik Hidayatullah'],
    ['5220411021', 'Umi Khasanah'],
    ['5220411022', 'Vino Bastian Putra'],
    ['5220411023', 'Wulan Sari Utami'],
    ['5220411024', 'Yusuf Al-Ghifari'],
  ];

  const students = [];
  const pushStudents = (courseId, list) => {
    for (const [nim, name] of list) {
      students.push({
        id: `mhs_${nim}`,
        courseId,
        nim,
        name,
        email: `${nim}@students.uty.ac.id`,
      });
    }
  };
  pushStudents('mk_pweb_a', baseStudentsA);
  pushStudents('mk_bd_b', baseStudentsB);
  pushStudents('mk_rpl_c', baseStudentsC);

  const sessions = [
    {
      id: 'ses_pweb_1',
      courseId: 'mk_pweb_a',
      meetingNo: 1,
      date: formatDateISO(addDays(today, -14)),
      startTime: '08:00',
      endTime: '10:30',
      method: 'Luring',
      topic: 'Kontrak Perkuliahan & Arsitektur Web Modern',
      notes: 'Seluruh mahasiswa mengikuti penjelasan RPS dan pembagian kelompok proyek.',
      code: 'WEB101',
      isOpen: false,
      createdAt: addDays(today, -14).toISOString(),
    },
    {
      id: 'ses_pweb_2',
      courseId: 'mk_pweb_a',
      meetingNo: 2,
      date: formatDateISO(addDays(today, -7)),
      startTime: '08:00',
      endTime: '10:30',
      method: 'Luring',
      topic: 'REST API Design & Autentikasi JWT',
      notes: 'Praktikum pembuatan endpoint CRUD dan pengujian dengan Thunder Client.',
      code: 'WEB202',
      isOpen: false,
      createdAt: addDays(today, -7).toISOString(),
    },
    {
      id: 'ses_pweb_3',
      courseId: 'mk_pweb_a',
      meetingNo: 3,
      date: todayISO,
      startTime: '08:00',
      endTime: '10:30',
      method: 'Hybrid',
      topic: 'Integrasi Database & State Management',
      notes: 'Sesi presensi sedang dibuka untuk mahasiswa luring maupun daring.',
      code: 'WEB303',
      isOpen: true,
      createdAt: today.toISOString(),
    },
    {
      id: 'ses_bd_1',
      courseId: 'mk_bd_b',
      meetingNo: 1,
      date: formatDateISO(addDays(today, -10)),
      startTime: '10:45',
      endTime: '13:15',
      method: 'Luring',
      topic: 'Pengantar Sistem Basis Data Terdistribusi',
      notes: 'Diskusi arsitektur client-server dan fragmentasi data.',
      code: 'BDT101',
      isOpen: false,
      createdAt: addDays(today, -10).toISOString(),
    },
    {
      id: 'ses_bd_2',
      courseId: 'mk_bd_b',
      meetingNo: 2,
      date: formatDateISO(addDays(today, -3)),
      startTime: '10:45',
      endTime: '13:15',
      method: 'Daring',
      topic: 'Replikasi Data & Konsistensi (CAP Theorem)',
      notes: 'Perkuliahan via Zoom Meeting, diikuti sesi tanya jawab.',
      code: 'BDT202',
      isOpen: false,
      createdAt: addDays(today, -3).toISOString(),
    },
    {
      id: 'ses_rpl_1',
      courseId: 'mk_rpl_c',
      meetingNo: 1,
      date: formatDateISO(addDays(today, -6)),
      startTime: '13:30',
      endTime: '15:10',
      method: 'Luring',
      topic: 'SDLC, Agile Scrum & Analisis Kebutuhan',
      notes: 'Pembentukan tim scrum dan penyusunan product backlog awal.',
      code: 'RPL101',
      isOpen: false,
      createdAt: addDays(today, -6).toISOString(),
    },
  ];

  const attendance = [];
  const mark = (sessionId, studentId, status, note = '', source = 'dosen', minsOffset = 0) => {
    attendance.push({
      id: genId('att'),
      sessionId,
      studentId,
      status, // H | I | S | A
      note,
      source,
      checkedInAt: new Date(Date.now() - minsOffset * 60000).toISOString(),
    });
  };

  // Seed meeting 1 & 2 for PWEB
  baseStudentsA.forEach(([nim], idx) => {
    const sid = `mhs_${nim}`;
    mark('ses_pweb_1', sid, idx === 7 ? 'I' : 'H', idx === 7 ? 'Acara keluarga' : '', 'dosen', 20000);
    mark(
      'ses_pweb_2',
      sid,
      idx === 4 ? 'S' : idx === 9 ? 'A' : 'H',
      idx === 4 ? 'Surat dokter terlampir' : '',
      'dosen',
      10000
    );
    // Meeting 3 (today, open): partial check-ins so lecturer can try marking & QR check-in
    if (idx < 6) {
      mark('ses_pweb_3', sid, 'H', '', 'qr', 12 - idx);
    }
  });

  // Seed BD
  baseStudentsB.forEach(([nim], idx) => {
    const sid = `mhs_${nim}`;
    mark('ses_bd_1', sid, idx === 2 ? 'S' : 'H', idx === 2 ? 'Izin sakit' : '', 'dosen', 14000);
    mark('ses_bd_2', sid, idx === 6 ? 'A' : idx === 2 ? 'I' : 'H', '', 'dosen', 4000);
  });

  // Seed RPL
  baseStudentsC.forEach(([nim], idx) => {
    const sid = `mhs_${nim}`;
    mark('ses_rpl_1', sid, idx === 5 ? 'I' : 'H', idx === 5 ? 'Tugas organisasi' : '', 'dosen', 8000);
  });

  return {
    globalTokenHash: hashPassword('UTYJOMBOR123'),
    lecturers: [
      {
        id: lecturerId,
        nidn: '0512088501',
        name: 'Dr. Budi Santoso, S.Kom., M.Cs.',
        email: 'budi.santoso@uty.ac.id',
        faculty: 'Fakultas Sains & Teknologi',
        department: 'Informatika',
        passwordHash: hashPassword('dosen123'),
      },
    ],
    authTokens: {},
    courses,
    students,
    sessions,
    attendance,
  };
}

function ensureStore() {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    if (STORE_PATH !== SEED_STORE_PATH && fs.existsSync(SEED_STORE_PATH)) {
      const seedRaw = fs.readFileSync(SEED_STORE_PATH, 'utf8');
      const parsed = JSON.parse(seedRaw);
      saveStore(parsed);
      return parsed;
    }
    const seed = buildSeedData();
    saveStore(seed);
    return seed;
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  return JSON.parse(raw);
}

let cache = null;

function getStore() {
  if (!cache) {
    cache = ensureStore();
  }
  return cache;
}

function saveStore(data = cache) {
  cache = data;
  try {
    const dir = path.dirname(STORE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // On read-only filesystems, keep state in memory without failing the request.
  }
}

function verifyGlobalToken(store, input) {
  const normalized = String(input || '').trim().toUpperCase();
  if (!normalized || !store.globalTokenHash) return false;
  return verifyPassword(normalized, store.globalTokenHash);
}

module.exports = {
  getStore,
  saveStore,
  hashPassword,
  verifyPassword,
  verifyGlobalToken,
  genId,
  genCode,
  getDayNameID,
  formatDateISO,
};
