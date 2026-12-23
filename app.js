(() => {
  "use strict";

  const supabase = window.WADAH_CINTA_SUPABASE;
  const STORAGE_BUCKET = "wadah-cinta-photos";
  const SETTINGS_BUCKET = "wadah-cinta-settings";
  const SETTINGS_KEY = "wadah-cinta-settings";
  const DEFAULT_START_DATE = "2024-01-01T00:00";
  const MAX_FILE_SIZE = 15 * 1024 * 1024;
  const MAX_SETTING_FILE_SIZE = 5 * 1024 * 1024;

  let photos = [];
  let currentFilter = "Semua";
  let currentPhotoId = null;
  let previewUrl = null;
  const objectUrls = new Map();
  const cropStates = {
    logo: { zoom: 1, x: 50, y: 50 },
    hero: { zoom: 1, x: 50, y: 50 },
  };
  const cropSources = {
    logo: "",
    hero: "",
  };
  const cropDirty = {
    logo: false,
    hero: false,
  };

  const elements = {
    gallery: document.getElementById("gallery"),
    galleryStatus: document.getElementById("galleryStatus"),
    emptyState: document.getElementById("emptyState"),
    uploadForm: document.getElementById("uploadForm"),
    photoInput: document.getElementById("photoInput"),
    categoryInput: document.getElementById("categoryInput"),
    uploaderInput: document.getElementById("uploaderInput"),
    captionInput: document.getElementById("captionInput"),
    captionCount: document.getElementById("captionCount"),
    imagePreview: document.getElementById("imagePreview"),
    videoPreview: document.getElementById("videoPreview"),
    dropZone: document.getElementById("dropZone"),
    saveButton: document.getElementById("saveButton"),
    formMessage: document.getElementById("formMessage"),
    exportButton: document.getElementById("exportButton"),
    importInput: document.getElementById("importInput"),
    backupMessage: document.getElementById("backupMessage"),
    lightbox: document.getElementById("lightbox"),
    lightboxImage: document.getElementById("lightboxImage"),
    lightboxVideo: document.getElementById("lightboxVideo"),
    lightboxMedia: document.querySelector(".lightbox-media"),
    lightboxCategory: document.getElementById("lightboxCategory"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    lightboxUploader: document.getElementById("lightboxUploader"),
    lightboxDate: document.getElementById("lightboxDate"),
    lightboxClose: document.getElementById("lightboxClose"),
    lightboxPrev: document.getElementById("lightboxPrev"),
    lightboxNext: document.getElementById("lightboxNext"),
    downloadPhotoButton: document.getElementById("downloadPhotoButton"),
    deletePhotoButton: document.getElementById("deletePhotoButton"),
    dateDialog: document.getElementById("dateDialog"),
    dateForm: document.getElementById("dateForm"),
    startDateInput: document.getElementById("startDateInput"),
    editDateButton: document.getElementById("editDateButton"),
    settingsButton: document.getElementById("settingsButton"),
    settingsDialog: document.getElementById("settingsDialog"),
    settingsForm: document.getElementById("settingsForm"),
    settingsClose: document.getElementById("settingsClose"),
    settingsReset: document.getElementById("settingsReset"),
    logoInput: document.getElementById("logoInput"),
    heroPhotoInput: document.getElementById("heroPhotoInput"),
    heroTextInput: document.getElementById("heroTextInput"),
    logoPreview: document.getElementById("logoPreview"),
    heroPhotoPreview: document.getElementById("heroPhotoPreview"),
    logoCropStage: document.getElementById("logoCropStage"),
    heroCropStage: document.getElementById("heroCropStage"),
    logoZoom: document.getElementById("logoZoom"),
    heroZoom: document.getElementById("heroZoom"),
    logoPositionX: document.getElementById("logoPositionX"),
    logoPositionY: document.getElementById("logoPositionY"),
    heroPositionX: document.getElementById("heroPositionX"),
    heroPositionY: document.getElementById("heroPositionY"),
    logoCropReset: document.getElementById("logoCropReset"),
    heroCropReset: document.getElementById("heroCropReset"),
    settingsMessage: document.getElementById("settingsMessage"),
    brandMark: document.getElementById("brandMark"),
    heroHeart: document.querySelector(".hero-heart"),
    heroPhotoImage: document.getElementById("heroPhotoImage"),
    heroHeartSymbol: document.getElementById("heroHeartSymbol"),
    heroHeartText: document.getElementById("heroHeartText"),
    logoutButton: document.getElementById("logoutButton"),
  };

  async function getAllPhotos() {
    const { data, error } = await supabase
      .from("photos")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((photo) => ({
      id: photo.id,
      storagePath: photo.storage_path,
      name: photo.file_name,
      type: photo.file_type,
      category: photo.category,
      caption: photo.caption,
      uploader: photo.uploader,
      createdAt: photo.created_at,
    }));
  }

  async function hydratePhoto(photo) {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(photo.storagePath);
    if (error) throw error;
    return { ...photo, blob: data };
  }

  async function putPhoto(photo) {
    const extensionMatch = photo.name.match(/\.([a-z0-9]{1,8})$/i);
    const extension = extensionMatch
      ? extensionMatch[1].toLowerCase()
      : "bin";
    const storagePath = `${photo.id}/photo.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, photo.blob, {
        contentType: photo.type,
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const row = {
      id: photo.id,
      storage_path: storagePath,
      file_name: photo.name,
      file_type: photo.type,
      category: photo.category,
      caption: photo.caption,
      uploader: photo.uploader,
      created_at: photo.createdAt,
    };
    const { data, error } = await supabase
      .from("photos")
      .insert(row)
      .select()
      .single();

    if (error) {
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
      throw error;
    }

    return {
      id: data.id,
      storagePath: data.storage_path,
      name: data.file_name,
      type: data.file_type,
      category: data.category,
      caption: data.caption,
      uploader: data.uploader,
      createdAt: data.created_at,
      blob: photo.blob,
    };
  }

  async function deletePhoto(id) {
    const { data, error } = await supabase
      .from("photos")
      .select("storage_path")
      .eq("id", id)
      .single();
    if (error) throw error;

    const { error: deleteError } = await supabase
      .from("photos")
      .delete()
      .eq("id", id);
    if (deleteError) throw deleteError;

    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([data.storage_path]);
    if (storageError) throw storageError;
  }

  async function clearPhotos() {
    const { data, error } = await supabase
      .from("photos")
      .select("id, storage_path");
    if (error) throw error;
    if (!data.length) return;

    const { error: deleteError } = await supabase
      .from("photos")
      .delete()
      .in("id", data.map((photo) => photo.id));
    if (deleteError) throw deleteError;

    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(data.map((photo) => photo.storage_path));
    if (storageError) throw storageError;
  }

  function getLegacyPhotos() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("wadah-cinta");

      request.onupgradeneeded = () => request.transaction.abort();
      request.onerror = () => {
        if (request.error?.name === "AbortError") {
          resolve([]);
          return;
        }
        reject(request.error || new Error("Gagal membuka data lama."));
      };
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("photos")) {
          database.close();
          resolve([]);
          return;
        }

        const transaction = database.transaction("photos", "readonly");
        const getAll = transaction.objectStore("photos").getAll();
        getAll.onsuccess = () => {
          database.close();
          resolve(getAll.result);
        };
        getAll.onerror = () => {
          database.close();
          reject(getAll.error || new Error("Gagal membaca data lama."));
        };
      };
    });
  }

  function clearLegacyPhotos() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("wadah-cinta");
      request.onupgradeneeded = () => {};
      request.onerror = () =>
        reject(request.error || new Error("Gagal membuka data lama."));
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("photos")) {
          database.close();
          resolve();
          return;
        }

        const transaction = database.transaction("photos", "readwrite");
        transaction.objectStore("photos").clear();
        transaction.oncomplete = () => {
          database.close();
          resolve();
        };
        transaction.onerror = () => {
          database.close();
          reject(
            transaction.error || new Error("Gagal menghapus data lama.")
          );
        };
      };
    });
  }

  async function migrateLegacyPhotos() {
    const legacyPhotos = await getLegacyPhotos();
    if (!legacyPhotos.length) return 0;

    for (const legacyPhoto of legacyPhotos) {
      const photo = normalizePhoto({
        ...legacyPhoto,
        id: makeId(),
      });
      await putPhoto(photo);
    }

    await clearLegacyPhotos();
    return legacyPhotos.length;
  }

  function makeId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function revokeObjectUrls() {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.clear();
  }

  function getPhotoUrl(photo) {
    if (!objectUrls.has(photo.id)) {
      objectUrls.set(photo.id, URL.createObjectURL(photo.blob));
    }
    return objectUrls.get(photo.id);
  }

  function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = value;
    return div.innerHTML;
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Tanggal tidak tersedia";
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  }

  function sortPhotos() {
    photos.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  function normalizeName(value) {
    if (value === "Dia") return "Nayla";
    if (value === "Aku") return "Hafidzi";
    return value;
  }

  function normalizePhoto(photo) {
    return {
      ...photo,
      category: normalizeName(photo.category),
      uploader: normalizeName(photo.uploader),
    };
  }

  function isVideo(photo) {
    return photo?.type?.startsWith("video/");
  }

  function updateCounts() {
    const counts = {
      Semua: photos.length,
      Nayla: 0,
      Hafidzi: 0,
    };
    photos.forEach((photo) => {
      if (counts[photo.category] !== undefined) counts[photo.category] += 1;
    });

    Object.entries(counts).forEach(([category, count]) => {
      const element = document.getElementById(`count${category}`);
      if (element) element.textContent = String(count);
    });
  }

  function renderGallery() {
    revokeObjectUrls();
    const filtered =
      currentFilter === "Semua"
        ? photos
        : photos.filter((photo) => photo.category === currentFilter);

    elements.gallery.innerHTML = "";
    elements.galleryStatus.textContent =
      currentFilter === "Semua"
        ? `${photos.length} kenangan tersimpan`
        : `${filtered.length} kenangan kategori ${currentFilter}`;

    elements.emptyState.classList.toggle(
      "visible",
      filtered.length === 0
    );
    elements.gallery.hidden = filtered.length === 0;

    filtered.forEach((photo) => {
      const item = document.createElement("div");
      item.className = "gallery-item";

      const card = document.createElement("button");
      card.type = "button";
      card.className = "gallery-card";
      card.dataset.id = photo.id;
      card.setAttribute(
        "aria-label",
        `Buka ${isVideo(photo) ? "video" : "foto"} ${photo.category}: ${photo.caption}`
      );

      const media = document.createElement(isVideo(photo) ? "video" : "img");
      media.src = getPhotoUrl(photo);
      media.setAttribute(
        "aria-label",
        photo.caption || `Media kategori ${photo.category}`
      );
      if (isVideo(photo)) {
        media.muted = true;
        media.playsInline = true;
        media.preload = "metadata";
      } else {
        media.alt = photo.caption || `Foto kategori ${photo.category}`;
        media.loading = "lazy";
      }

      const copy = document.createElement("div");
      copy.className = "gallery-card-copy";

      const top = document.createElement("div");
      top.className = "gallery-card-top";
      const category = document.createElement("span");
      category.textContent = photo.category;
      const date = document.createElement("span");
      date.textContent = formatDate(photo.createdAt);
      top.append(category, date);

      const caption = document.createElement("p");
      caption.textContent = photo.caption;
      copy.append(top, caption);
      card.append(media, copy);
      card.addEventListener("click", () => openLightbox(photo.id));

      const actions = document.createElement("div");
      actions.className = "gallery-actions";

      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.className = "gallery-download";
      downloadButton.textContent = "Simpan";
      downloadButton.setAttribute(
        "aria-label",
        `Simpan ${isVideo(photo) ? "video" : "foto"} ${photo.caption}`
      );
      downloadButton.addEventListener("click", () =>
        downloadPhoto(photo)
      );

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "gallery-delete";
      deleteButton.textContent = "Hapus";
      deleteButton.setAttribute(
        "aria-label",
        `Hapus foto ${photo.caption}`
      );
      deleteButton.addEventListener("click", () => removePhoto(photo.id));

      actions.append(downloadButton, deleteButton);
      item.append(card, actions);
      elements.gallery.append(item);
    });

    updateCounts();
  }

  function getVisiblePhotos() {
    return currentFilter === "Semua"
      ? photos
      : photos.filter((photo) => photo.category === currentFilter);
  }

  function openLightbox(id) {
    const photo = photos.find((item) => item.id === id);
    if (!photo) return;

    currentPhotoId = id;
    const url = getPhotoUrl(photo);
    elements.lightboxMedia.classList.toggle("has-video", isVideo(photo));
    if (isVideo(photo)) {
      elements.lightboxVideo.src = url;
      elements.lightboxVideo.setAttribute(
        "aria-label",
        photo.caption || `Video kategori ${photo.category}`
      );
      elements.lightboxImage.removeAttribute("src");
      elements.downloadPhotoButton.textContent = "Simpan video";
    } else {
      elements.lightboxImage.src = url;
      elements.lightboxImage.alt =
        photo.caption || `Foto kategori ${photo.category}`;
      elements.lightboxVideo.pause();
      elements.lightboxVideo.removeAttribute("src");
      elements.downloadPhotoButton.textContent = "Simpan foto";
    }
    elements.lightboxCategory.textContent = photo.category;
    elements.lightboxCaption.textContent = photo.caption;
    elements.lightboxUploader.textContent =
      `Diunggah oleh ${photo.uploader || "—"}`;
    elements.lightboxDate.textContent = formatDate(photo.createdAt);
    elements.lightbox.showModal();
  }

  function navigateLightbox(direction) {
    const visible = getVisiblePhotos();
    if (!visible.length) return;
    const index = visible.findIndex((photo) => photo.id === currentPhotoId);
    const nextIndex =
      (index + direction + visible.length) % visible.length;
    openLightbox(visible[nextIndex].id);
  }

  function closeLightbox() {
    if (elements.lightbox.open) elements.lightbox.close();
    elements.lightboxVideo.pause();
    elements.lightboxVideo.removeAttribute("src");
    elements.lightboxImage.removeAttribute("src");
    elements.lightboxMedia.classList.remove("has-video");
    currentPhotoId = null;
  }

  async function removePhoto(id) {
    const photo = photos.find((item) => item.id === id);
    if (!photo) return;

    const confirmed = window.confirm(
      "Hapus foto ini dari galeri? Tindakan ini tidak dapat dibatalkan."
    );
    if (!confirmed) return;

    try {
      await deletePhoto(photo.id);
      photos = photos.filter((item) => item.id !== photo.id);
      if (currentPhotoId === photo.id) closeLightbox();
      renderGallery();
    } catch (error) {
      window.alert(`Foto gagal dihapus: ${error.message}`);
    }
  }

  async function removeCurrentPhoto() {
    await removePhoto(currentPhotoId);
  }

  function downloadPhoto(photo) {
    if (!photo?.blob) {
      window.alert("Foto belum siap untuk disimpan.");
      return;
    }

    const url = URL.createObjectURL(photo.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = photo.name || `wadah-cinta-${photo.id}`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadCurrentPhoto() {
    const photo = photos.find((item) => item.id === currentPhotoId);
    if (photo) downloadPhoto(photo);
  }

  function handleImagePreview(file) {
    if (!file) return;
    if (
      !file.type.startsWith("image/") &&
      !file.type.startsWith("video/")
    ) {
      elements.formMessage.textContent =
        "Pilih file gambar atau video yang valid.";
      elements.photoInput.value = "";
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      elements.formMessage.textContent =
        "Ukuran foto/video maksimal 15 MB.";
      elements.photoInput.value = "";
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    const isVideoFile = file.type.startsWith("video/");
    elements.imagePreview.removeAttribute("src");
    elements.videoPreview.pause();
    elements.videoPreview.removeAttribute("src");
    elements.dropZone.classList.toggle("has-image", !isVideoFile);
    elements.dropZone.classList.toggle("has-video", isVideoFile);
    if (isVideoFile) {
      elements.videoPreview.src = previewUrl;
    } else {
      elements.imagePreview.src = previewUrl;
    }
    elements.formMessage.textContent = "";
  }

  async function savePhoto(event) {
    event.preventDefault();
    const file = elements.photoInput.files[0];
    const caption = elements.captionInput.value.trim();
    const category = elements.categoryInput.value;
    const uploader = elements.uploaderInput.value;

    if (!file || !caption || !category || !uploader) {
      elements.formMessage.textContent =
        "Lengkapi foto/video, kategori, uploader, dan caption.";
      return;
    }

    elements.saveButton.disabled = true;
    elements.saveButton.textContent = "Menyimpan...";

    const photo = {
      id: makeId(),
      blob: file,
      name: file.name,
      type: file.type,
      category,
      caption,
      uploader,
      createdAt: new Date().toISOString(),
    };

    try {
      const savedPhoto = await putPhoto(photo);
      photos.push(savedPhoto);
      sortPhotos();
      renderGallery();
      resetUploadForm();
      elements.formMessage.textContent =
        "Kenangan berhasil disimpan di Supabase.";
      document.getElementById("galeri").scrollIntoView({ behavior: "smooth" });
    } catch (error) {
      elements.formMessage.textContent =
        `Gagal menyimpan media: ${error.message}`;
    } finally {
      elements.saveButton.disabled = false;
      elements.saveButton.textContent = "Simpan kenangan";
    }
  }

  function resetUploadForm() {
    elements.uploadForm.reset();
    elements.captionCount.textContent = "0";
    elements.dropZone.classList.remove("has-image");
    elements.dropZone.classList.remove("has-video");
    elements.imagePreview.removeAttribute("src");
    elements.videoPreview.pause();
    elements.videoPreview.removeAttribute("src");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () =>
        reject(reader.error || new Error("Gagal membaca media."));
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    return fetch(dataUrl).then((response) => {
      if (!response.ok) throw new Error("Data media cadangan tidak valid.");
      return response.blob();
    });
  }

  async function exportBackup() {
    elements.exportButton.disabled = true;
    elements.backupMessage.textContent = "Menyiapkan cadangan...";

    try {
      const items = [];
      for (const photo of photos) {
        items.push({
          id: photo.id,
          name: photo.name,
          type: photo.type,
          category: photo.category,
          caption: photo.caption,
          uploader: photo.uploader,
          createdAt: photo.createdAt,
          image: await blobToDataUrl(photo.blob),
        });
      }

      const backup = {
        app: "Wadah Cinta",
        version: 1,
        exportedAt: new Date().toISOString(),
        photos: items,
      };
      const blob = new Blob([JSON.stringify(backup)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `wadah-cinta-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      elements.backupMessage.textContent =
        `Cadangan ${items.length} foto berhasil dibuat.`;
    } catch (error) {
      elements.backupMessage.textContent =
        `Ekspor gagal: ${error.message}`;
    } finally {
      elements.exportButton.disabled = false;
    }
  }

  function validateBackup(data) {
    if (!data || data.app !== "Wadah Cinta" || !Array.isArray(data.photos)) {
      throw new Error("Format cadangan tidak dikenali.");
    }

    const validCategories = ["Nayla", "Hafidzi", "Kita", "Dia", "Aku"];
    const validUploaders = ["Hafidzi", "Nayla", "Aku", "Dia"];
    data.photos.forEach((photo) => {
      if (
        !photo.id ||
        !photo.image ||
        !validCategories.includes(photo.category) ||
        !validUploaders.includes(photo.uploader) ||
        typeof photo.caption !== "string"
      ) {
        throw new Error("Cadangan berisi data foto yang tidak valid.");
      }
    });
  }

  async function importBackup(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;

    elements.backupMessage.textContent = "Memeriksa cadangan...";

    try {
      const data = JSON.parse(await file.text());
      validateBackup(data);

      const shouldReplace = window.confirm(
        `Impor ${data.photos.length} foto? Foto yang sudah ada akan diganti oleh cadangan ini.`
      );
      if (!shouldReplace) {
        elements.backupMessage.textContent = "Impor dibatalkan.";
        return;
      }

      elements.backupMessage.textContent = "Mengimpor foto...";
      const imported = [];
      for (const item of data.photos) {
        const blob = await dataUrlToBlob(item.image);
        imported.push(normalizePhoto({
          id: makeId(),
          blob,
          name: item.name || "foto",
          type: blob.type || item.type || "image/jpeg",
          category: item.category,
          caption: item.caption,
          uploader: item.uploader,
          createdAt: item.createdAt || new Date().toISOString(),
        }));
      }

      await clearPhotos();
      for (const photo of imported) await putPhoto(photo);
      photos = imported;
      sortPhotos();
      renderGallery();
      elements.backupMessage.textContent =
        `${imported.length} foto berhasil diimpor.`;
    } catch (error) {
      elements.backupMessage.textContent =
        `Impor gagal: ${error.message}`;
    }
  }

  function getSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () =>
        reject(reader.error || new Error("Gagal membaca gambar."));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  function cropImageSource(source, maxSize, crop) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onerror = () =>
        reject(new Error("Gambar tidak dapat dibaca."));
      image.onload = () => {
        const target = Math.min(maxSize, 900);
        const baseScale = Math.max(
          target / image.width,
          target / image.height
        );
        const zoom = Number(crop.zoom) || 1;
        const width = image.width * baseScale * zoom;
        const height = image.height * baseScale * zoom;
        const x = (target - width) * (Number(crop.x) / 100);
        const y = (target - height) * (Number(crop.y) / 100);
        const canvas = document.createElement("canvas");
        canvas.width = target;
        canvas.height = target;
        const context = canvas.getContext("2d");
        context.drawImage(image, x, y, width, height);
        resolve(canvas.toDataURL("image/webp", 0.86));
      };
      image.src = source;
    });
  }

  async function resizeSettingImage(file, maxSize, crop) {
    if (!file.type.startsWith("image/")) {
      throw new Error("Pilih file gambar yang valid.");
    }
    if (file.size > MAX_SETTING_FILE_SIZE) {
      throw new Error("Ukuran gambar maksimal 5 MB.");
    }
    return cropImageSource(await readFileAsDataUrl(file), maxSize, crop);
  }

  function applyCropPreview(type) {
    const state = cropStates[type];
    const preview =
      type === "logo" ? elements.logoPreview : elements.heroPhotoPreview;
    if (cropSources[type]) {
      preview.src = cropSources[type];
    } else {
      preview.removeAttribute("src");
    }
    preview.style.transform = `scale(${state.zoom})`;
    preview.style.objectPosition = `${state.x}% ${state.y}%`;
  }

  function setCropState(type, state) {
    const parsedZoom = Number(state.zoom);
    const parsedX = Number(state.x);
    const parsedY = Number(state.y);
    cropStates[type] = {
      zoom: Number.isFinite(parsedZoom) ? parsedZoom : 1,
      x: Number.isFinite(parsedX)
        ? Math.max(0, Math.min(100, parsedX))
        : 50,
      y: Number.isFinite(parsedY)
        ? Math.max(0, Math.min(100, parsedY))
        : 50,
    };
    const zoom = type === "logo" ? elements.logoZoom : elements.heroZoom;
    const positionX =
      type === "logo" ? elements.logoPositionX : elements.heroPositionX;
    const positionY =
      type === "logo" ? elements.logoPositionY : elements.heroPositionY;
    zoom.value = String(cropStates[type].zoom);
    positionX.value = String(cropStates[type].x);
    positionY.value = String(cropStates[type].y);
    applyCropPreview(type);
  }

  function bindCropEditor(type) {
    const stage =
      type === "logo" ? elements.logoCropStage : elements.heroCropStage;
    const zoom = type === "logo" ? elements.logoZoom : elements.heroZoom;
    const positionX =
      type === "logo" ? elements.logoPositionX : elements.heroPositionX;
    const positionY =
      type === "logo" ? elements.logoPositionY : elements.heroPositionY;
    const reset =
      type === "logo" ? elements.logoCropReset : elements.heroCropReset;
    let dragStart = null;

    const updateState = () => {
      cropDirty[type] = true;
      setCropState(type, {
        zoom: zoom.value,
        x: positionX.value,
        y: positionY.value,
      });
    };

    [zoom, positionX, positionY].forEach((control) =>
      control.addEventListener("input", updateState)
    );

    reset.addEventListener("click", () => {
      cropDirty[type] = true;
      setCropState(type, { zoom: 1, x: 50, y: 50 });
    });

    stage.addEventListener("pointerdown", (event) => {
      if (!cropSources[type]) return;
      stage.setPointerCapture(event.pointerId);
      dragStart = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        stateX: cropStates[type].x,
        stateY: cropStates[type].y,
      };
    });

    stage.addEventListener("pointermove", (event) => {
      if (!dragStart || dragStart.pointerId !== event.pointerId) return;
      const rect = stage.getBoundingClientRect();
      cropDirty[type] = true;
      setCropState(type, {
        zoom: cropStates[type].zoom,
        x:
          dragStart.stateX +
          ((event.clientX - dragStart.x) / rect.width) * 100,
        y:
          dragStart.stateY +
          ((event.clientY - dragStart.y) / rect.height) * 100,
      });
    });

    stage.addEventListener("pointerup", () => {
      dragStart = null;
    });
  }

  function applyAppearanceSettings() {
    const settings = getSettings();
    const heroText = settings.heroText || "bersama, selalu";

    elements.heroHeartText.textContent = heroText;
    elements.heroTextInput.value = heroText;

    if (settings.logoImage) {
      elements.brandMark.innerHTML = "";
      const logo = document.createElement("img");
      logo.src = settings.logoImage;
      logo.alt = "Logo Wadah Cinta";
      logo.style.cssText =
        "display:block;width:34px;height:34px;object-fit:cover;border-radius:50%;";
      elements.brandMark.append(logo);
      elements.brandMark.classList.add("has-image");
      elements.brandMark.style.overflow = "hidden";
    } else {
      elements.brandMark.textContent = "W";
      elements.brandMark.classList.remove("has-image");
      elements.brandMark.style.removeProperty("overflow");
    }

    if (settings.heroImage) {
      elements.heroPhotoImage.src = settings.heroImage;
      elements.heroPhotoImage.hidden = false;
      elements.heroHeartSymbol.hidden = true;
      elements.heroHeart.classList.add("has-photo");
      elements.heroHeart.style.overflow = "hidden";
      elements.heroPhotoImage.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;";
    } else {
      elements.heroPhotoImage.removeAttribute("src");
      elements.heroPhotoImage.hidden = true;
      elements.heroHeartSymbol.hidden = false;
      elements.heroHeart.classList.remove("has-photo");
      elements.heroHeart.style.removeProperty("overflow");
      elements.heroPhotoImage.style.cssText = "";
    }
  }

  async function uploadAppearanceImage(dataUrl, path) {
      const blob = await dataUrlToBlob(dataUrl);
      const { error } = await supabase.storage
        .from(SETTINGS_BUCKET)
        .upload(path, blob, {
          contentType: "image/webp",
          upsert: true,
        });
      if (error) throw error;
      return path;
    }

    async function saveRemoteAppearanceSettings(settings) {
      const logoPath = settings.logoImage
        ? await uploadAppearanceImage(settings.logoImage, "shared/logo.webp")
        : null;
      const heroPath = settings.heroImage
        ? await uploadAppearanceImage(settings.heroImage, "shared/hero.webp")
        : null;

      const row = {
        id: "shared",
        logo_path: logoPath,
        hero_path: heroPath,
        hero_text: settings.heroText || "bersama, selalu",
        logo_crop: settings.logoCrop || { zoom: 1, x: 50, y: 50 },
        hero_crop: settings.heroCrop || { zoom: 1, x: 50, y: 50 },
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from("appearance_settings")
        .upsert(row, { onConflict: "id" });
      if (error) throw error;
    }

    async function loadRemoteAppearanceSettings() {
      const { data, error } = await supabase
        .from("appearance_settings")
        .select("*")
        .eq("id", "shared")
        .maybeSingle();
      if (error) throw error;
      if (!data) return;

      const settings = {
        heroText: data.hero_text || "bersama, selalu",
        logoCrop: data.logo_crop || { zoom: 1, x: 50, y: 50 },
        heroCrop: data.hero_crop || { zoom: 1, x: 50, y: 50 },
      };

      if (data.logo_path) {
        const { data: logoBlob, error: logoError } = await supabase.storage
          .from(SETTINGS_BUCKET)
          .download(data.logo_path);
        if (logoError) throw logoError;
        settings.logoImage = await blobToDataUrl(logoBlob);
      }

      if (data.hero_path) {
        const { data: heroBlob, error: heroError } = await supabase.storage
          .from(SETTINGS_BUCKET)
          .download(data.hero_path);
        if (heroError) throw heroError;
        settings.heroImage = await blobToDataUrl(heroBlob);
      }

      saveSettings({ ...getSettings(), ...settings });
      applyAppearanceSettings();
    }

    function subscribeToAppearanceSettings() {
      supabase
        .channel("shared-appearance-settings")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "appearance_settings",
            filter: "id=eq.shared",
          },
          () => {
            loadRemoteAppearanceSettings().catch((error) => {
              elements.settingsMessage.textContent =
                `Pengaturan online gagal diperbarui: ${error.message}`;
            });
          }
        )
        .subscribe();
  }

  function openSettingsDialog() {
    const settings = getSettings();
    elements.heroTextInput.value = settings.heroText || "bersama, selalu";
    cropSources.logo = settings.logoImage || "";
    cropSources.hero = settings.heroImage || "";
    cropDirty.logo = false;
    cropDirty.hero = false;
    setCropState(
      "logo",
      settings.logoCrop || { zoom: 1, x: 50, y: 50 }
    );
    setCropState(
      "hero",
      settings.heroCrop || { zoom: 1, x: 50, y: 50 }
    );
    elements.settingsMessage.textContent = "";
    elements.settingsDialog.showModal();
  }

  async function saveAppearanceSettings(event) {
    event.preventDefault();
    elements.settingsMessage.textContent = "Menyimpan pengaturan...";

    try {
      const settings = getSettings();
      const logoFile = elements.logoInput.files[0];
      const heroPhotoFile = elements.heroPhotoInput.files[0];

      if (logoFile) {
        settings.logoImage = await resizeSettingImage(
          logoFile,
          256,
          cropStates.logo
        );
      } else if (cropDirty.logo && cropSources.logo) {
        settings.logoImage = await cropImageSource(
          cropSources.logo,
          256,
          cropStates.logo
        );
      }
      if (heroPhotoFile) {
        settings.heroImage = await resizeSettingImage(
          heroPhotoFile,
          900,
          cropStates.hero
        );
      } else if (cropDirty.hero && cropSources.hero) {
        settings.heroImage = await cropImageSource(
          cropSources.hero,
          900,
          cropStates.hero
        );
      }
      settings.logoCrop = { ...cropStates.logo };
      settings.heroCrop = { ...cropStates.hero };
      settings.heroText =
        elements.heroTextInput.value.trim() || "bersama, selalu";

      saveSettings(settings);
      applyAppearanceSettings();
      await saveRemoteAppearanceSettings(settings);
      elements.settingsDialog.close();
    } catch (error) {
      elements.settingsMessage.textContent =
        `Pengaturan gagal disimpan: ${error.message}`;
    }
  }

  function resetAppearanceSettings() {
    const settings = getSettings();
    delete settings.logoImage;
    delete settings.heroImage;
    delete settings.logoCrop;
    delete settings.heroCrop;
    delete settings.heroText;
    saveSettings(settings);
    applyAppearanceSettings();
    saveRemoteAppearanceSettings(settings).catch((error) => {
      elements.settingsMessage.textContent =
        `Tampilan lokal dikembalikan, tetapi sinkronisasi gagal: ${error.message}`;
    });
    elements.logoInput.value = "";
    elements.heroPhotoInput.value = "";
    cropSources.logo = "";
    cropSources.hero = "";
    cropDirty.logo = false;
    cropDirty.hero = false;
    setCropState("logo", { zoom: 1, x: 50, y: 50 });
    setCropState("hero", { zoom: 1, x: 50, y: 50 });
    elements.settingsMessage.textContent =
      "Tampilan awal berhasil dikembalikan.";
  }

  function getStartDate() {
    const settings = getSettings();
    const date = new Date(settings.startDate || DEFAULT_START_DATE);
    return Number.isNaN(date.getTime())
      ? new Date(DEFAULT_START_DATE)
      : date;
  }

  function updateCounter() {
    const start = getStartDate();
    const now = new Date();
    let years = now.getFullYear() - start.getFullYear();
    let months = now.getMonth() - start.getMonth();
    let days = now.getDate() - start.getDate();
    let hours = now.getHours() - start.getHours();

    if (hours < 0) {
      hours += 24;
      days -= 1;
    }
    if (days < 0) {
      const previousMonth = new Date(
        now.getFullYear(),
        now.getMonth(),
        0
      ).getDate();
      days += previousMonth;
      months -= 1;
    }
    if (months < 0) {
      months += 12;
      years -= 1;
    }

    document.getElementById("counterYears").textContent =
      String(Math.max(0, years));
    document.getElementById("counterMonths").textContent =
      String(Math.max(0, months));
    document.getElementById("counterDays").textContent =
      String(Math.max(0, days));
    document.getElementById("counterHours").textContent =
      String(Math.max(0, hours));
    document.getElementById("counterDate").textContent =
      `Mulai sejak ${new Intl.DateTimeFormat("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
      }).format(start)}`;
  }

  function openDateDialog() {
    const date = getStartDate();
    const localValue = new Date(
      date.getTime() - date.getTimezoneOffset() * 60000
    )
      .toISOString()
      .slice(0, 16);
    elements.startDateInput.value = localValue;
    elements.dateDialog.showModal();
  }

  function saveStartDate(event) {
    event.preventDefault();
    const value = elements.startDateInput.value;
    if (!value) return;
    saveSettings({ ...getSettings(), startDate: value });
    elements.dateDialog.close();
    updateCounter();
  }

  function bindEvents() {
    document.querySelectorAll(".filter-button").forEach((button) => {
      button.addEventListener("click", () => {
        currentFilter = button.dataset.filter;
        document
          .querySelectorAll(".filter-button")
          .forEach((item) => item.classList.toggle("active", item === button));
        renderGallery();
      });
    });

    elements.uploadForm.addEventListener("submit", savePhoto);
    elements.photoInput.addEventListener("change", () =>
      handleImagePreview(elements.photoInput.files[0])
    );
    elements.captionInput.addEventListener("input", () => {
      elements.captionCount.textContent =
        String(elements.captionInput.value.length);
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      elements.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        elements.dropZone.classList.add("dragging");
      });
    });
    ["dragleave", "drop"].forEach((eventName) => {
      elements.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        elements.dropZone.classList.remove("dragging");
      });
    });
    elements.dropZone.addEventListener("drop", (event) => {
      const file = event.dataTransfer.files[0];
      if (!file) return;
      const transfer = new DataTransfer();
      transfer.items.add(file);
      elements.photoInput.files = transfer.files;
      handleImagePreview(file);
    });

    elements.exportButton.addEventListener("click", exportBackup);
    elements.importInput.addEventListener("change", importBackup);
    elements.lightboxClose.addEventListener("click", closeLightbox);
    elements.lightboxPrev.addEventListener("click", () =>
      navigateLightbox(-1)
    );
    elements.lightboxNext.addEventListener("click", () =>
      navigateLightbox(1)
    );
    elements.deletePhotoButton.addEventListener("click", removeCurrentPhoto);
    elements.downloadPhotoButton.addEventListener(
      "click",
      downloadCurrentPhoto
    );
    elements.lightbox.addEventListener("click", (event) => {
      if (event.target === elements.lightbox) closeLightbox();
    });

    elements.editDateButton.addEventListener("click", openDateDialog);
    elements.settingsButton.addEventListener("click", openSettingsDialog);
    elements.settingsClose.addEventListener("click", () =>
      elements.settingsDialog.close()
    );
    elements.settingsForm.addEventListener("submit", saveAppearanceSettings);
    elements.settingsReset.addEventListener("click", resetAppearanceSettings);
    elements.logoInput.addEventListener("change", () => {
      const file = elements.logoInput.files[0];
      if (!file) return;
      readFileAsDataUrl(file).then((source) => {
        cropSources.logo = source;
        cropDirty.logo = true;
        setCropState("logo", { zoom: 1, x: 50, y: 50 });
      }).catch((error) => {
        elements.settingsMessage.textContent =
          `Logo gagal dibaca: ${error.message}`;
      });
    });
    elements.heroPhotoInput.addEventListener("change", () => {
      const file = elements.heroPhotoInput.files[0];
      if (!file) return;
      readFileAsDataUrl(file).then((source) => {
        cropSources.hero = source;
        cropDirty.hero = true;
        setCropState("hero", { zoom: 1, x: 50, y: 50 });
      }).catch((error) => {
        elements.settingsMessage.textContent =
          `Foto gagal dibaca: ${error.message}`;
      });
    });
    bindCropEditor("logo");
    bindCropEditor("hero");
    elements.logoutButton.addEventListener("click", async () => {
      await supabase.auth.signOut();
      window.location.replace("login.html");
    });
    elements.dateForm.addEventListener("submit", saveStartDate);

    document.addEventListener("keydown", (event) => {
      if (!elements.lightbox.open) return;
      if (event.key === "ArrowLeft") navigateLightbox(-1);
      if (event.key === "ArrowRight") navigateLightbox(1);
      if (event.key === "Escape") closeLightbox();
    });
  }

  async function init() {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError || !session) {
      window.location.replace("login.html");
      return;
    }

    bindEvents();
    applyAppearanceSettings();
    try {
      await loadRemoteAppearanceSettings();
      subscribeToAppearanceSettings();
    } catch (error) {
      elements.settingsMessage.textContent =
        `Pengaturan online belum dapat dimuat: ${error.message}`;
    }
    updateCounter();
    setInterval(updateCounter, 60 * 1000);

    try {
      const migratedCount = await migrateLegacyPhotos();
      if (migratedCount) {
        elements.galleryStatus.textContent =
          `Memindahkan ${migratedCount} foto lama...`;
      }
      const storedPhotos = await getAllPhotos();
      photos = await Promise.all(storedPhotos.map(hydratePhoto));
      photos = photos.map(normalizePhoto);
      sortPhotos();
      renderGallery();
    } catch (error) {
      elements.galleryStatus.textContent =
        `Penyimpanan Supabase tidak tersedia: ${error.message}`;
      elements.emptyState.classList.add("visible");
    }
  }

  init();
})();
