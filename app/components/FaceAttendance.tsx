'use client';

import { chooseAttendanceMatch } from '@/app/lib/attendanceMatch';
import { todayLocal } from '@/app/lib/dateLocal';

import React, { useState, useRef, useEffect, useCallback } from 'react';

/* ── Types ── */
interface FaceData {
  pegawaiId: string;
  nik: string;
  nama: string;
  descriptor: number[];  // face descriptor array
  registeredAt: string;
}

interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

interface AbsensiFaceRecord {
  id: string;
  pegawaiId: string;
  nama: string;
  nik: string;
  tanggal: string;
  jam: string;
  jenis: 'masuk' | 'pulang';
  lokasi: GeoPosition;
  confidence: number;
  updatedAt?: number; // timestamp edit — dipakai merge sinkronisasi antar perangkat
}

// Koordinat kantor — dapat diatur admin (tersinkron antar perangkat via sync).
// Default Jakarta, GANTI ke lokasi kantor sebenarnya lewat panel "📍 Lokasi Kantor".
const OFFICE_LOCATION_KEY = 'mma_office_location';
const DEFAULT_OFFICE_LOCATION = { lat: -6.2088, lng: 106.8456, radiusKm: 2.0 };

interface OfficeLocation {
  lat: number;
  lng: number;
  radiusKm: number;
  alamat?: string;
}

function loadOfficeLocation(): OfficeLocation {
  if (typeof window === 'undefined') return DEFAULT_OFFICE_LOCATION;
  try {
    const raw = localStorage.getItem(OFFICE_LOCATION_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (typeof p?.lat === 'number' && typeof p?.lng === 'number' && isFinite(p.lat) && isFinite(p.lng)) {
        return { ...DEFAULT_OFFICE_LOCATION, ...p, radiusKm: typeof p.radiusKm === 'number' && p.radiusKm > 0 ? p.radiusKm : DEFAULT_OFFICE_LOCATION.radiusKm };
      }
    }
  } catch {}
  return DEFAULT_OFFICE_LOCATION;
}

function saveOfficeLocation(loc: OfficeLocation) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFICE_LOCATION_KEY, JSON.stringify(loc));
    window.dispatchEvent(new Event('office-location-updated'));
  } catch {}
}

/* ── Helpers ── */
function getDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const FACE_STORAGE_KEY = 'mma_face_data';
const ABSENSI_FACE_KEY = 'mma_absensi_face';

function loadFaceData(): FaceData[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FACE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveFaceData(data: FaceData[]) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(FACE_STORAGE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}

function loadAbsensiFace(): AbsensiFaceRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ABSENSI_FACE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveAbsensiFace(records: AbsensiFaceRecord[]) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(ABSENSI_FACE_KEY, JSON.stringify(records)); } catch { /* ignore */ }
  window.dispatchEvent(new Event('face-absensi-updated'));
}

/** Reset rekap absensi: hapus riwayat absen (masuk/pulang) di SEMUA perangkat
 *  (tombstone server + hapus lokal), TANPA menyentuh data wajah terdaftar.
 *  Rekap dimulai ulang dari hari ini (auto-Alfa tidak menghitung hari sebelumnya). */
export async function resetRekapAbsensi(): Promise<void> {
  try {
    await fetch(`/api/data?key=${ABSENSI_FACE_KEY}`, { method: 'DELETE' });
  } catch { /* offline — tetap lanjut hapus lokal */ }
  try { localStorage.setItem('mma_absensi_reset_at', JSON.stringify(todayLocal())); } catch {}
  try {
    localStorage.removeItem(ABSENSI_FACE_KEY);
    window.dispatchEvent(new Event('face-absensi-updated'));
    window.dispatchEvent(new CustomEvent('global-data-reset', { detail: { key: ABSENSI_FACE_KEY } }));
    window.dispatchEvent(new Event('shared-data-updated'));
  } catch {}
}

/* ── face-api.js CDN ── */
const FACEAPI_CDN = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
const MODEL_BASE = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';

// Global promise untuk load face-api (biar gak double-load)
let faceApiLoadPromise: Promise<void> | null = null;

function loadFaceApiScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject('SSR');
  if ((window as any).faceapi) return Promise.resolve();
  if (faceApiLoadPromise) return faceApiLoadPromise;

  faceApiLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = FACEAPI_CDN;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { faceApiLoadPromise = null; reject(new Error('Gagal memuat face-api.js')); };
    document.head.appendChild(script);
  });
  return faceApiLoadPromise;
}

function getFaceApi() {
  return (window as any).faceapi;
}

interface PegawaiSimple {
  id: string;
  nama: string;
  nik: string;
}

interface Props {
  pegawai: PegawaiSimple[];
  isAdmin?: boolean;
}

/* ═══════════════════════════════════════════════════════════════════ */
export default function FaceAttendance({ pegawai, isAdmin = true }: Props) {
  const [mode, setMode] = useState<'menu' | 'register' | 'absensi' | 'riwayat'>('menu');
  const [selectedPegawai, setSelectedPegawai] = useState('');

  // Jika bukan admin dan masuk ke register, redirect ke menu
  if (!isAdmin && mode === 'register') setMode('menu');

  return (
    <div>
      <div className="mb-1 h-1 w-16 rounded-full bg-gradient-to-r from-purple-500 to-pink-400" />
      <h2 className="text-lg font-bold text-slate-800 sm:text-xl">🤳 Face Absensi</h2>
      <p className="mt-1 text-sm text-slate-500">Absensi dengan pengenalan wajah & verifikasi lokasi — anti titip absen.</p>

      {mode === 'menu' && (
        <div className={`mt-6 grid gap-4 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {/* Daftar Wajah — hanya Admin */}
          {isAdmin && (
            <button onClick={() => setMode('register')}
              className="rounded-2xl border-2 border-purple-200 bg-purple-50 p-6 text-center hover:border-purple-400 transition group">
              <p className="text-5xl mb-3">📸</p>
              <p className="font-bold text-purple-700 group-hover:text-purple-900">Daftar Wajah</p>
              <p className="text-xs text-purple-500 mt-1">Ambil foto wajah untuk dikenali sistem</p>
            </button>
          )}
          <button onClick={() => setMode('absensi')}
            className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-6 text-center hover:border-emerald-400 transition group">
            <p className="text-5xl mb-3">✅</p>
            <p className="font-bold text-emerald-700 group-hover:text-emerald-900">Absen Sekarang</p>
            <p className="text-xs text-emerald-500 mt-1">Face recognize + GPS — hadir dalam 3 detik</p>
          </button>
          <button onClick={() => setMode('riwayat')}
            className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-6 text-center hover:border-slate-400 transition group">
            <p className="text-5xl mb-3">📜</p>
            <p className="font-bold text-slate-700 group-hover:text-slate-900">Riwayat Absen</p>
            <p className="text-xs text-slate-500 mt-1">Lihat log absensi face recognition</p>
          </button>
        </div>
      )}

      {mode === 'menu' && <LokasiKantorPanel isAdmin={isAdmin} />}

      {mode === 'register' && (
        <FaceRegister
          key={selectedPegawai}
          pegawai={pegawai}
          selectedPegawai={selectedPegawai}
          onSelectPegawai={setSelectedPegawai}
          onBack={() => setMode('menu')}
        />
      )}

      {mode === 'absensi' && (
        <FaceAbsensi pegawai={pegawai} onBack={() => setMode('menu')} />
      )}

      {mode === 'riwayat' && (
        <RiwayatAbsensiFace onBack={() => setMode('menu')} isAdmin={isAdmin} />
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* FACE REGISTRATION                                                 */
/* ═══════════════════════════════════════════════════════════════════ */
function FaceRegister({ pegawai, selectedPegawai, onSelectPegawai, onBack }: {
  pegawai: PegawaiSimple[];
  selectedPegawai: string;
  onSelectPegawai: (id: string) => void;
  onBack: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'init' | 'loading' | 'ready' | 'capturing' | 'done' | 'error'>('init');
  const [error, setError] = useState('');
  const [capturedCount, setCapturedCount] = useState(0);
  const descriptorsRef = useRef<Float32Array[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [existingFaces, setExistingFaces] = useState<FaceData[]>([]);

  const selected = pegawai.find(p => p.id === selectedPegawai);

  // Cek existing faces
  useEffect(() => {
    setExistingFaces(loadFaceData().filter(f => f.pegawaiId === selectedPegawai));
  }, [selectedPegawai]);

  // Cleanup stream
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const startCamera = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      await loadFaceApiScript();
      const faceapi = getFaceApi();
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE);

      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      descriptorsRef.current = [];
      setCapturedCount(0);
      setState('ready');
    } catch (e: any) {
      setError(e.message || 'Gagal mengakses kamera');
      setState('error');
    }
  }, []);

  const captureFace = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const faceapi = getFaceApi();
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setState('capturing');

    // Detect face & get descriptor
    const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptors();
    const detection = detections.length === 1 ? detections[0] : null;

    if (!detection) {
      setError('Pastikan tepat satu wajah terlihat jelas di kamera.');
      setState('ready');
      return;
    }

    // Draw on canvas
    ctx.drawImage(video, 0, 0);
    const dims = faceapi.matchDimensions(canvas, video, true);
    const resized = faceapi.resizeResults(detection, dims);
    faceapi.draw.drawDetections(canvas, resized);

    descriptorsRef.current.push(detection.descriptor);
    setCapturedCount(prev => prev + 1);
    setError('');
    setState('ready');
  }, []);

  const saveRegistration = useCallback(() => {
    if (descriptorsRef.current.length === 0 || !selected) {
      setError('Ambil minimal 1 foto wajah terlebih dahulu.');
      return;
    }

    if (!window.confirm(`Simpan wajah untuk ${selected.nama} (NIK ${selected.nik})?`)) return;

    // Average descriptors
    const avgDescriptor = new Float32Array(128);
    for (let i = 0; i < 128; i++) {
      let sum = 0;
      for (const d of descriptorsRef.current) sum += d[i];
      avgDescriptor[i] = sum / descriptorsRef.current.length;
    }

    const allFaces = loadFaceData();
    // Hapus data lama pegawai ini
    const filtered = allFaces.filter(f => f.pegawaiId !== selected.id);
    const newFace: FaceData = {
      pegawaiId: selected.id,
      nik: selected.nik,
      nama: selected.nama,
      descriptor: Array.from(avgDescriptor),
      registeredAt: new Date().toISOString(),
    };
    filtered.push(newFace);
    saveFaceData(filtered);
    setExistingFaces([newFace]);
    setState('done');
  }, [selected]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const handleBack = () => {
    stopCamera();
    onBack();
  };

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between mb-4">
        <button onClick={handleBack} className="text-sm text-purple-600 hover:text-purple-800 font-semibold">← Kembali</button>
        {state === 'ready' && <span className="text-xs text-slate-400">📸 {capturedCount} foto diambil</span>}
      </div>

      {/* Pilih Pegawai */}
      <div className="mb-4">
        <label className="text-xs font-semibold text-slate-600 block mb-1">Pegawai</label>
        <select disabled={state === 'loading' || state === 'capturing'} value={selectedPegawai} onChange={e => { onSelectPegawai(e.target.value); stopCamera(); setState('init'); }}
          className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-slate-700 focus:border-purple-500 focus:outline-none">
          <option value="">Pilih pegawai</option>
          {pegawai.map(p => <option key={p.id} value={p.id}>{p.nama} ({p.nik})</option>)}
        </select>
      </div>

      {/* Status: sudah terdaftar */}
      {existingFaces.length > 0 && state === 'init' && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-4">
          <p className="text-sm font-semibold text-emerald-700">✅ Wajah sudah terdaftar</p>
          <p className="text-xs text-emerald-500 mt-1">Terdaftar: {new Date(existingFaces[0].registeredAt).toLocaleString('id-ID')}</p>
          <p className="text-xs text-slate-400 mt-2">Klik "Buka Kamera" untuk mendaftar ulang.</p>
        </div>
      )}

      {/* Camera view */}
      <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
        <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
        {state === 'init' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50">
            <button disabled={!selected} onClick={startCamera} className="rounded-xl bg-purple-500 px-6 py-3 text-white font-bold hover:bg-purple-600 transition">
              📸 Buka Kamera
            </button>
          </div>
        )}
        {state === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50">
            <div className="text-white text-center">
              <div className="animate-spin w-10 h-10 border-4 border-white border-t-transparent rounded-full mx-auto mb-3" />
              <p className="text-sm">Memuat model AI...</p>
            </div>
          </div>
        )}
        {state === 'capturing' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/30">
            <p className="text-white text-lg font-bold animate-pulse">📸 Memproses...</p>
          </div>
        )}
      </div>

      {/* Controls */}
      {state === 'ready' && (
        <div className="mt-3 flex gap-3">
          <button onClick={captureFace} className="flex-1 rounded-xl bg-purple-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-600 transition">
            📸 Ambil Foto ({capturedCount})
          </button>
          <button onClick={saveRegistration} disabled={capturedCount === 0}
            className="flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:bg-slate-300 transition">
            💾 Simpan Pendaftaran
          </button>
        </div>
      )}

      {state === 'done' && (
        <div className="mt-4 rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-6 text-center">
          <p className="text-4xl mb-3">🎉</p>
          <p className="text-lg font-bold text-emerald-700">Pendaftaran Wajah Berhasil!</p>
          <p className="text-sm text-emerald-600 mt-1">{selected?.nama} — {capturedCount} foto diproses</p>
          <button onClick={handleBack} className="mt-4 rounded-xl bg-emerald-500 px-6 py-2 text-sm font-semibold text-white hover:bg-emerald-600 transition">✅ Selesai</button>
        </div>
      )}

      {state === 'error' && (
        <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-4">
          <p className="text-sm font-semibold text-red-600">❌ {error}</p>
          <button onClick={startCamera} className="mt-2 text-sm text-red-500 underline">Coba Lagi</button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* FACE ABSENSI (Recognize + Geo)                                    */
/* ═══════════════════════════════════════════════════════════════════ */
function FaceAbsensi({ pegawai, onBack }: {
  pegawai: PegawaiSimple[];
  onBack: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'init' | 'choose' | 'loading' | 'ready' | 'scanning' | 'success' | 'error'>('init');
  const [jenisAbsen, setJenisAbsen] = useState<'masuk' | 'pulang'>('masuk');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ nama: string; confidence: number; jam: string; jenis: 'masuk' | 'pulang'; lokasi: GeoPosition } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Rekap absen hari ini — semua pegawai (identitas dikenali lewat wajah saat scan)
  const [todayRecords, setTodayRecords] = useState<AbsensiFaceRecord[]>(() =>
    loadAbsensiFace().filter(r => r.tanggal === todayLocal())
  );
  useEffect(() => {
    const reload = () => setTodayRecords(loadAbsensiFace().filter(r => r.tanggal === todayLocal()));
    window.addEventListener('face-absensi-updated', reload);
    window.addEventListener('storage', reload);
    window.addEventListener('shared-data-updated', reload);
    return () => {
      window.removeEventListener('face-absensi-updated', reload);
      window.removeEventListener('storage', reload);
      window.removeEventListener('shared-data-updated', reload);
    };
  }, []);

  const masukCount = todayRecords.filter(r => r.jenis === 'masuk').length;
  const pulangCount = todayRecords.filter(r => r.jenis === 'pulang').length;

  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    };
  }, []);

  const startScanning = useCallback(async (jenis: 'masuk' | 'pulang') => {
    setJenisAbsen(jenis);
    setState('loading');
    setError('');

    // Cek apakah wajah sudah terdaftar
    const allowed = new Map(pegawai.map(p => [p.id, p]));
    const faces = loadFaceData().filter(f => allowed.has(f.pegawaiId));
    if (faces.length === 0) {
      setError('Belum ada data wajah terdaftar. Silakan daftarkan wajah terlebih dahulu.');
      setState('error');
      return;
    }

    // Request geo-location dulu
    let geoPos: GeoPosition | null = null;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 });
      });
      geoPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
    } catch {
      setError('Gagal mendapatkan lokasi GPS. Pastikan GPS aktif dan izinkan akses lokasi.');
      setState('error');
      return;
    }

    // Cek jarak ke kantor
    const office = loadOfficeLocation();
    const distance = getDistanceKm(geoPos.lat, geoPos.lng, office.lat, office.lng);
    if (distance > office.radiusKm) {
      setError(`Anda berada di luar area kantor (${distance.toFixed(1)} km dari kantor). Maksimal radius: ${office.radiusKm} km.`);
      setState('error');
      return;
    }

    try {
      await loadFaceApiScript();
      const faceapi = getFaceApi();
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE);

      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setState('ready');

      // Auto-scan setelah 1 detik
      await new Promise(resolve => setTimeout(resolve, 1500));
      {
        if (!videoRef.current) return;
        setState('scanning');

        const detections = await faceapi.detectAllFaces(videoRef.current, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptors();
        if (!videoRef.current) return;
        const detection = detections.length === 1 ? detections[0] : null;

        if (!detection) {
          stopCamera();
          setError('Pastikan tepat satu wajah terlihat jelas di kamera.');
          setState('error');
          return;
        }

        if (canvasRef.current && videoRef.current) {
          const canvas = canvasRef.current;
          canvas.width = videoRef.current.videoWidth;
          canvas.height = videoRef.current.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoRef.current, 0, 0);
            const dims = faceapi.matchDimensions(canvas, videoRef.current, true);
            const resized = faceapi.resizeResults(detection, dims);
            faceapi.draw.drawDetections(canvas, resized);
          }
        }

        stopCamera();

        const match = chooseAttendanceMatch(faces.map(face => ({
          id: face.pegawaiId,
          distance: faceapi.euclideanDistance(detection.descriptor, new Float32Array(face.descriptor)) as number,
        })));
        const matchedFace = match ? allowed.get(match.id) : undefined;
        if (!match || !matchedFace) {
          setError('Wajah tidak dikenali atau hasilnya ambigu. Coba lagi dengan pencahayaan yang baik.');
          setState('error');
          return;
        }
        const confidence = Math.round((1 - match.distance) * 100);
        const jam = new Date().toLocaleTimeString('id-ID');

        // Validasi per orang yang dikenali (bukan per pegawai terpilih)
        const today = todayLocal();
        const todayAll = loadAbsensiFace().filter(r => r.tanggal === today);
        const myMasuk = todayAll.find(r => r.pegawaiId === matchedFace.id && r.jenis === 'masuk');
        const myPulang = todayAll.find(r => r.pegawaiId === matchedFace.id && r.jenis === 'pulang');
        if (jenis === 'masuk' && myMasuk) {
          setError(`Anda sudah absen MASUK hari ini jam ${myMasuk.jam}.`);
          setState('error');
          return;
        }
        if (jenis === 'pulang' && !myMasuk) {
          setError('Anda belum absen MASUK hari ini. Silakan absen masuk dulu.');
          setState('error');
          return;
        }
        if (jenis === 'pulang' && myPulang) {
          setError(`Anda sudah absen PULANG hari ini jam ${myPulang.jam}.`);
          setState('error');
          return;
        }

        // Simpan ke riwayat
        const records = loadAbsensiFace();
        records.unshift({
          id: `face-${Date.now()}`,
          pegawaiId: matchedFace.id,
          nama: matchedFace.nama,
          nik: matchedFace.nik,
          tanggal: today,
          jam,
          jenis,
          lokasi: geoPos!,
          confidence,
          updatedAt: Date.now(),
        });
        const saved = records.slice(0, 50);
        saveAbsensiFace(saved);
        setTodayRecords(saved.filter(r => r.tanggal === today));

        setResult({
          nama: matchedFace.nama,
          confidence,
          jam,
          jenis,
          lokasi: geoPos!,
        });
        setState('success');
      }

    } catch (e: any) {
      stopCamera();
      setError(e.message || 'Gagal mengakses kamera');
      setState('error');
    }
  }, [pegawai]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const handleBack = () => {
    stopCamera();
    onBack();
  };

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between mb-4">
        <button onClick={handleBack} className="text-sm text-purple-600 hover:text-purple-800 font-semibold">← Kembali</button>
        {state === 'ready' && <span className="text-xs text-slate-400 animate-pulse">🔍 Mencari wajah...</span>}
        {jenisAbsen === 'masuk' && (state === 'ready' || state === 'scanning') && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">🟢 Masuk</span>
        )}
        {jenisAbsen === 'pulang' && (state === 'ready' || state === 'scanning') && (
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-700">🟠 Pulang</span>
        )}
      </div>

      {/* Camera view */}
      <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
        <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

        {state === 'init' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/60 gap-4 p-4">
            <p className="text-white text-lg font-bold mb-2">Pilih Jenis Absensi</p>

            {/* Status hari ini */}
            <div className="flex gap-2 text-xs">
              <span className={`rounded-full px-3 py-1 text-white ${masukCount > 0 ? 'bg-emerald-500/80' : 'bg-slate-500/60'}`}>✅ Masuk: {masukCount}</span>
              <span className={`rounded-full px-3 py-1 text-white ${pulangCount > 0 ? 'bg-orange-500/80' : 'bg-slate-500/60'}`}>🟠 Pulang: {pulangCount}</span>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => startScanning('masuk')}
                className="rounded-xl px-6 py-3 text-white font-bold text-lg transition shadow-lg bg-emerald-500 hover:bg-emerald-600"
              >
                🟢 Absen Masuk
              </button>
              <button
                onClick={() => startScanning('pulang')}
                className="rounded-xl px-6 py-3 text-white font-bold text-lg transition shadow-lg bg-orange-500 hover:bg-orange-600"
              >
                🟠 Absen Pulang
              </button>
            </div>
            <p className="text-xs text-white/60">
              {masukCount === 0
                ? 'Absen Masuk dulu sebelum bisa Absen Pulang.'
                : 'Identitas dicek lewat wajah saat scan — validasi otomatis per orang.'}
            </p>
          </div>
        )}
        {state === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50">
            <div className="text-white text-center">
              <div className="animate-spin w-10 h-10 border-4 border-white border-t-transparent rounded-full mx-auto mb-3" />
              <p className="text-sm">Memuat AI & mendeteksi lokasi...</p>
            </div>
          </div>
        )}
        {state === 'scanning' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/30">
            <div className="text-white text-center">
              <div className="animate-pulse text-4xl mb-3">🤖</div>
              <p className="text-lg font-bold">Mengenali wajah...</p>
              <p className="text-xs mt-1 opacity-70">Tahan posisi, jangan bergerak</p>
            </div>
          </div>
        )}
      </div>

      {/* Info geo */}
      {state === 'ready' && (
        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 justify-center">
          <span>📍 GPS aktif</span>
          <span>•</span>
          <span>🎯 Face recognition aktif</span>
        </div>
      )}

      {/* Success */}
      {state === 'success' && result && (
        <div className={`mt-4 rounded-2xl border-2 p-6 text-center ${result.jenis === 'masuk' ? 'bg-emerald-50 border-emerald-300' : 'bg-orange-50 border-orange-300'}`}>
          <p className="text-5xl mb-3">{result.jenis === 'masuk' ? '🟢' : '🟠'}</p>
          <p className={`text-lg font-bold ${result.jenis === 'masuk' ? 'text-emerald-700' : 'text-orange-700'}`}>
            Absen {result.jenis === 'masuk' ? 'Masuk' : 'Pulang'} Berhasil!
          </p>
          <p className={`text-2xl font-bold mt-2 ${result.jenis === 'masuk' ? 'text-emerald-600' : 'text-orange-600'}`}>{result.nama}</p>
          <div className="mt-3 flex items-center justify-center gap-4 text-sm text-slate-600">
            <span>🕐 {result.jam}</span>
            <span>🎯 {result.confidence}% match</span>
            <span>📍 {result.lokasi.lat.toFixed(4)}, {result.lokasi.lng.toFixed(4)}</span>
          </div>
          <button onClick={handleBack} className="mt-5 rounded-xl bg-purple-500 px-6 py-2 text-sm font-semibold text-white hover:bg-purple-600 transition">👍 Selesai</button>
        </div>
      )}

      {/* Error */}
      {state === 'error' && (
        <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-5">
          <p className="text-sm font-semibold text-red-600">❌ {error}</p>
          <div className="flex gap-2 mt-3">
            <button onClick={() => startScanning(jenisAbsen)} className="rounded-lg bg-red-100 px-4 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-200">🔄 Coba Lagi</button>
            <button onClick={handleBack} className="rounded-lg bg-slate-100 px-4 py-1.5 text-sm text-slate-600 hover:bg-slate-200">← Kembali</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* RIWAYAT ABSENSI FACE                                              */
/* ═══════════════════════════════════════════════════════════════════ */
function RiwayatAbsensiFace({ onBack, isAdmin = false }: { onBack: () => void; isAdmin?: boolean }) {
  const [records, setRecords] = useState<AbsensiFaceRecord[]>([]);

  useEffect(() => {
    const reload = () => setRecords(loadAbsensiFace());
    reload();
    window.addEventListener('face-absensi-updated', reload);
    window.addEventListener('storage', reload);
    window.addEventListener('shared-data-updated', reload);
    return () => {
      window.removeEventListener('face-absensi-updated', reload);
      window.removeEventListener('storage', reload);
      window.removeEventListener('shared-data-updated', reload);
    };
  }, []);

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between mb-4">
        <button onClick={onBack} className="text-sm text-purple-600 hover:text-purple-800 font-semibold">← Kembali</button>
        {isAdmin && records.length > 0 && (
          <button onClick={async () => {
            if (window.confirm('Hapus semua riwayat absen di semua perangkat?\nData wajah terdaftar TIDAK dihapus.\nRekap dimulai ulang dari hari ini.')) {
              await resetRekapAbsensi();
              setRecords([]);
            }
          }}
            className="text-xs text-red-400 hover:text-red-600">Hapus Semua</button>
        )}
      </div>

      {records.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          <p className="text-5xl mb-3">📜</p>
          <p className="font-semibold">Belum ada riwayat absensi.</p>
          <p className="text-sm mt-1">Lakukan absensi face recognition terlebih dahulu.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead><tr className="bg-purple-50 text-xs uppercase text-purple-500">
              {['Tanggal','Jam','Jenis','Nama','NIK','Match','Lokasi'].map(c => <th key={c} className="px-3 py-3 font-semibold whitespace-nowrap">{c}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {records.map(r => (
                <tr key={r.id} className="hover:bg-purple-50/20">
                  <td className="px-3 py-2.5 text-slate-600">{r.tanggal}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-700">{r.jam}</td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.jenis === 'masuk' ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'}`}>
                      {r.jenis === 'masuk' ? '🟢 Masuk' : '🟠 Pulang'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-700">{r.nama}</td>
                  <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">{r.nik}</td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.confidence >= 80 ? 'bg-emerald-100 text-emerald-700' : r.confidence >= 60 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                      {r.confidence}%
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[10px] text-slate-400">
                    {r.lokasi.lat.toFixed(4)}, {r.lokasi.lng.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* PANEL LOKASI KANTOR — atur koordinat & radius absensi              */
/* ═══════════════════════════════════════════════════════════════════ */
function LokasiKantorPanel({ isAdmin }: { isAdmin: boolean }) {
  const [office, setOffice] = useState<OfficeLocation>(() => loadOfficeLocation());
  const [f, setF] = useState({ lat: '', lng: '', radiusKm: '', alamat: '' });
  const [msg, setMsg] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);

  useEffect(() => {
    const reload = () => {
      const o = loadOfficeLocation();
      setOffice(o);
      setF({ lat: String(o.lat), lng: String(o.lng), radiusKm: String(o.radiusKm), alamat: o.alamat || '' });
    };
    reload();
    window.addEventListener('office-location-updated', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener('office-location-updated', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  const pakaiLokasiSaya = () => {
    if (!navigator.geolocation) { setMsg('Browser tidak mendukung GPS.'); return; }
    setGpsBusy(true);
    setMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setF(prev => ({ ...prev, lat: String(pos.coords.latitude.toFixed(6)), lng: String(pos.coords.longitude.toFixed(6)) }));
        setMsg('✅ Koordinat diisi dari posisi kamu sekarang — cek radius lalu Simpan.');
        setGpsBusy(false);
      },
      () => { setMsg('Gagal ambil GPS. Pastikan izin lokasi aktif, atau isi koordinat manual.'); setGpsBusy(false); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const simpan = () => {
    const lat = parseFloat(f.lat);
    const lng = parseFloat(f.lng);
    const radiusKm = parseFloat(f.radiusKm) || office.radiusKm;
    if (!isFinite(lat) || !isFinite(lng)) { setMsg('Isi latitude & longitude yang valid.'); return; }
    saveOfficeLocation({ lat, lng, radiusKm: Math.max(0.1, radiusKm), alamat: f.alamat.trim() || undefined });
    setMsg('✅ Lokasi kantor tersimpan & tersinkron ke semua perangkat.');
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-bold text-slate-700">📍 Lokasi Kantor (radius absensi)</summary>
      <p className="mt-2 text-xs text-slate-500">
        Lokasi sekarang: <strong>{office.lat}, {office.lng}</strong> · radius <strong>{office.radiusKm} km</strong>
        {office.alamat ? ` · ${office.alamat}` : ''}
        {office.lat === DEFAULT_OFFICE_LOCATION.lat && office.lng === DEFAULT_OFFICE_LOCATION.lng && (
          <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-700">⚠ masih default (Jakarta) — atur ke lokasi kantor sebenarnya!</span>
        )}
      </p>

      {isAdmin ? (
        <div className="mt-3 space-y-2">
          <button onClick={pakaiLokasiSaya} disabled={gpsBusy}
            className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:bg-slate-300">
            {gpsBusy ? '⏳ Ambil GPS…' : '🎯 Gunakan Lokasi Saya Sekarang'}
          </button>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input value={f.lat} onChange={e => setF({ ...f, lat: e.target.value })} placeholder="Latitude (cth -6.9175)" className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
            <input value={f.lng} onChange={e => setF({ ...f, lng: e.target.value })} placeholder="Longitude (cth 107.6191)" className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
            <input value={f.radiusKm} onChange={e => setF({ ...f, radiusKm: e.target.value })} placeholder="Radius km (cth 1)" className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
            <input value={f.alamat} onChange={e => setF({ ...f, alamat: e.target.value })} placeholder="Alamat (opsional)" className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
          </div>
          <div className="flex items-center gap-2">
            <button onClick={simpan} className="rounded-xl bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700">💾 Simpan Lokasi</button>
            {msg && <span className="text-xs text-slate-500">{msg}</span>}
          </div>
          <p className="text-[10px] text-slate-400">Cara cepat: berdiri di kantor → klik "Gunakan Lokasi Saya Sekarang" → atur radius (mis. 0,5 km) → Simpan. Berlaku untuk semua perangkat.</p>
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-400">Hanya admin yang bisa mengubah lokasi kantor.</p>
      )}
    </details>
  );
}
