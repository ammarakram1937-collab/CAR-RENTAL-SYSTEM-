import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { FLEET_IMAGES, resolveVehicleImage } from '../lib/formatters';
import { createVehicle, updateVehicle } from '../services/rentalService';
import type { Booking, UserAccount, Vehicle, VehicleStatus } from '../types/domain';

interface Props {
  open: boolean;
  onClose: () => void;
  userAccount: UserAccount;
  vehicles: Vehicle[];
  bookings: Booking[];
  editingVehicle?: Vehicle | null;
  onSaved?: (message: string) => void;
}

const TRANSMISSION_OPTIONS = ['Automatic', 'Manual', 'CVT', 'AGS'] as const;

export function VehicleFormModal({
  open,
  onClose,
  userAccount,
  vehicles,
  bookings,
  editingVehicle = null,
  onSaved,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    name: '',
    brand: '',
    model: '',
    year: new Date().getFullYear(),
    registrationNumber: '',
    colour: '',
    transmission: 'Automatic',
    dailyRate: 8500,
    imageUrl: '',
    description: '',
    status: 'Available' as VehicleStatus,
  });

  useEffect(() => {
    if (!open) return;
    setError(null);
    setImageError(null);
    setUploadingImage(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (editingVehicle) {
      setForm({
        name: editingVehicle.name,
        brand: editingVehicle.brand,
        model: editingVehicle.model,
        year: editingVehicle.year,
        registrationNumber: editingVehicle.registrationNumber,
        colour: editingVehicle.colour || '',
        transmission: editingVehicle.transmission || 'Automatic',
        dailyRate: editingVehicle.dailyRate,
        imageUrl: editingVehicle.imageUrl || '',
        description: editingVehicle.description || '',
        status: editingVehicle.status,
      });
    } else {
      setForm({
        name: '',
        brand: '',
        model: '',
        year: new Date().getFullYear(),
        registrationNumber: '',
        colour: '',
        transmission: 'Automatic',
        dailyRate: 8500,
        imageUrl: '',
        description: '',
        status: 'Available',
      });
    }
  }, [open, editingVehicle]);

  if (!open) return null;

  const hasCustomImage = Boolean(form.imageUrl.trim());
  const previewImage = resolveVehicleImage(
    form.imageUrl,
    `${form.brand} ${form.model} ${form.name}`,
  );

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Unable to read the selected image file.'));
        }
      };
      reader.onerror = () => reject(new Error('Unable to read the selected image file.'));
      reader.readAsDataURL(file);
    });

  const optimizeLargeMobileImage = async (file: File): Promise<string> => {
    const rawDataUrl = await readFileAsDataUrl(file);
    // Preserve animated GIFs or already compact images directly
    if (file.type === 'image/gif' || file.size <= 2 * 1024 * 1024) {
      return rawDataUrl;
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.85);
        resolve(compressed.startsWith('data:image/jpeg') ? compressed : rawDataUrl);
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageError(null);
    if (file.type && !file.type.startsWith('image/')) {
      setImageError('Please select a valid image file (JPG, PNG, WebP, or GIF).');
      e.target.value = '';
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setImageError('Image file is too large. Please select an image under 25 MB.');
      e.target.value = '';
      return;
    }

    setUploadingImage(true);
    try {
      const imageData = await optimizeLargeMobileImage(file);

      const res = await authFetch('/api/vehicles/upload-image', {
        method: 'POST',
        body: JSON.stringify({ imageData }),
      });
      const json = (await res.json()) as { imageUrl?: string; error?: string };
      if (!res.ok || !json.imageUrl) {
        throw new Error(json.error || 'Unable to upload vehicle image.');
      }

      setForm((prev) => ({ ...prev, imageUrl: json.imageUrl || '' }));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Unable to upload vehicle image.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleRemoveImage = () => {
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setForm((prev) => ({ ...prev, imageUrl: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      if (editingVehicle) {
        const hasActiveBooking = bookings.some(
          (b) => b.vehicleId === editingVehicle.id && b.status === 'Active',
        );
        await updateVehicle(
          userAccount.uid,
          userAccount.email,
          editingVehicle,
          {
            name: form.name.trim(),
            brand: form.brand.trim(),
            model: form.model.trim(),
            year: Number(form.year),
            registrationNumber: form.registrationNumber.trim().toUpperCase(),
            colour: form.colour.trim(),
            transmission: form.transmission.trim(),
            dailyRate: Number(form.dailyRate),
            imageUrl: form.imageUrl.trim(),
            description: form.description.trim(),
            status: form.status,
          },
          hasActiveBooking,
        );
        onSaved?.(`Updated ${form.name.trim()} successfully.`);
      } else {
        await createVehicle(
          userAccount.uid,
          userAccount.email,
          {
            name: form.name.trim(),
            brand: form.brand.trim(),
            model: form.model.trim(),
            year: Number(form.year),
            registrationNumber: form.registrationNumber.trim().toUpperCase(),
            colour: form.colour.trim(),
            transmission: form.transmission.trim(),
            dailyRate: Number(form.dailyRate),
            imageUrl: form.imageUrl.trim(),
            description: form.description.trim(),
            status: form.status,
          },
          vehicles,
        );
        onSaved?.(`Added ${form.name.trim()} (${form.registrationNumber.trim().toUpperCase()}) to the AL-MAKAH MOTORS fleet.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save vehicle.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              {editingVehicle ? `Edit ${editingVehicle.name}` : 'Add New Fleet Vehicle'}
            </h3>
            <p className="text-xs text-slate-400">
              AL-MAKAH MOTORS · Register vehicle specifications &amp; daily PKR rate
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Vehicle Name *</label>
              <input
                required
                minLength={2}
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Toyota Corolla Altis 1.6"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Registration Number *</label>
              <input
                required
                minLength={2}
                maxLength={32}
                value={form.registrationNumber}
                onChange={(e) =>
                  setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })
                }
                placeholder="e.g. LEA-25-4510"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Brand *</label>
              <input
                required
                minLength={1}
                maxLength={60}
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="e.g. Toyota"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Model *</label>
              <input
                required
                minLength={1}
                maxLength={60}
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="e.g. Corolla Altis"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Manufacturing Year *</label>
              <input
                required
                type="number"
                min={1980}
                max={2035}
                value={form.year}
                onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Colour *</label>
              <input
                required
                maxLength={40}
                value={form.colour}
                onChange={(e) => setForm({ ...form, colour: e.target.value })}
                placeholder="e.g. Pearl White, Black, Silver"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Transmission *</label>
              <select
                required
                value={form.transmission}
                onChange={(e) => setForm({ ...form, transmission: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
              >
                {TRANSMISSION_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Daily Rental Rate (PKR) *</label>
              <input
                required
                type="number"
                min={500}
                max={10000000}
                step={100}
                value={form.dailyRate}
                onChange={(e) => setForm({ ...form, dailyRate: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
              />
            </div>

            {editingVehicle && (
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Availability Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as VehicleStatus })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="Available">Available</option>
                  <option value="Reserved">Reserved</option>
                  <option value="Currently Rented">Currently Rented</option>
                  <option value="Under Maintenance">Under Maintenance</option>
                </select>
              </div>
            )}

            <div className={editingVehicle ? '' : 'sm:col-span-2'}>
              <label className="block text-xs text-slate-300 mb-1.5">Vehicle Image (Optional)</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileSelect}
                className="hidden"
                aria-label="Select Image from Gallery / Device"
              />
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <img
                  src={previewImage}
                  alt="Vehicle preview"
                  referrerPolicy="no-referrer"
                  className="w-20 h-14 rounded-lg object-cover border border-slate-800 shrink-0 bg-slate-950"
                />
                <div className="flex-1 space-y-2 min-w-0">
                  <input
                    maxLength={500}
                    value={form.imageUrl}
                    onChange={(e) => {
                      setImageError(null);
                      setForm({ ...form, imageUrl: e.target.value });
                    }}
                    placeholder="Optional image URL (or upload from gallery/device)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingImage || busy}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-blue-400" />
                      {uploadingImage
                        ? 'Uploading...'
                        : hasCustomImage
                          ? 'Change Image'
                          : 'Upload Image'}
                    </button>
                    {hasCustomImage && (
                      <button
                        type="button"
                        disabled={uploadingImage || busy}
                        onClick={handleRemoveImage}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 disabled:opacity-60 text-xs font-medium text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove Image
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={uploadingImage || busy}
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] text-slate-400 hover:text-slate-200 underline decoration-slate-700 underline-offset-2 disabled:opacity-60 cursor-pointer"
                    >
                      Select Image from Gallery / Device
                    </button>
                  </div>
                </div>
              </div>
              {imageError && (
                <p className="mt-1.5 text-xs text-rose-400">{imageError}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]">
                <span className="text-slate-400">Studio presets:</span>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  Auto-Match
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setImageError(null);
                    setForm({ ...form, imageUrl: FLEET_IMAGES.sedan });
                  }}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Executive Sedan
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setImageError(null);
                    setForm({ ...form, imageUrl: FLEET_IMAGES.suv });
                  }}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Luxury SUV
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setImageError(null);
                    setForm({ ...form, imageUrl: FLEET_IMAGES.compact });
                  }}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Compact City
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">Description (Optional)</label>
            <textarea
              rows={2}
              maxLength={1000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Fuel type, seating capacity, interior notes..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || uploadingImage}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
            >
              {busy ? 'Saving...' : editingVehicle ? 'Update Vehicle' : 'Save Vehicle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
