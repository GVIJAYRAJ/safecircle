import React, { useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryWarning,
  BellRing,
  Crosshair,
  LocateFixed,
  MapPin,
  Plus,
  Radio,
  Shield,
  TrafficCone,
  Trash2,
} from 'lucide-react';
import type {
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  LocationPermissionState,
  SafeZone,
  SafeZoneCategory,
  SharingDuration,
  UserProfile,
} from '../../types/safecircle';
import { getMemberInitials, SafeCircleMap } from '../maps/SafeCircleMap';
import { PlaceAutocompleteInput } from '../maps/PlaceAutocompleteInput';
import { PoiSearchBar, type PoiSearchResult } from '../maps/PoiSearchBar';
import { createSafeZone, deleteSafeZone, updateSafeZone } from '../../lib/firestoreService';
import {
  classifyLocationFreshness,
  formatBatteryStatus,
  formatCoords,
  formatRelativeTime,
  isLowBattery,
} from '../../lib/geo';
import { ConfirmDialog } from '../ConfirmDialog';

const MemberStripAvatar: React.FC<{
  name: string;
  photoURL?: string;
  ringColor: string;
}> = ({ name, photoURL, ringColor }) => {
  const [imgError, setImgError] = useState(false);
  if (photoURL && !imgError) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-7 h-7 rounded-full object-cover shrink-0"
        style={{ border: `2px solid ${ringColor}` }}
      />
    );
  }
  return (
    <span
      className="w-7 h-7 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0"
      style={{ backgroundColor: '#0F172A', border: `2px solid ${ringColor}` }}
    >
      {getMemberInitials(name)}
    </span>
  );
};

interface MapAndZonesViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  myMember: FamilyMember | null;
  safeZones: SafeZone[];
  activeJourney: Journey | null;
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  permissionState: LocationPermissionState;
  deviceBattery?: { level: number; charging: boolean } | null;
  onRequestGps: () => void;
  onToggleSharing: (enabled: boolean, duration: SharingDuration) => void;
}

export const MapAndZonesView: React.FC<MapAndZonesViewProps> = ({
  profile,
  language,
  activeGroup,
  members,
  myMember,
  safeZones,
  activeJourney,
  currentCoords,
  permissionState,
  deviceBattery,
  onRequestGps,
  onToggleSharing,
}) => {
  const isTa = language === 'ta';
  const [zoneName, setZoneName] = useState('');
  const [zoneSearch, setZoneSearch] = useState('');
  const [zoneCategory, setZoneCategory] = useState<SafeZoneCategory>('home');
  const [zoneRadius, setZoneRadius] = useState(250);
  const [pickedCenter, setPickedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [notifyArrival, setNotifyArrival] = useState(true);
  const [notifyDeparture, setNotifyDeparture] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [pendingDeleteZone, setPendingDeleteZone] = useState<SafeZone | null>(null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [poiResults, setPoiResults] = useState<PoiSearchResult[]>([]);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [showTraffic, setShowTraffic] = useState<boolean>(() => {
    try {
      return localStorage.getItem('safecircle_traffic_layer') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleTraffic = () => {
    setShowTraffic((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('safecircle_traffic_layer', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const visibleMembers = members.filter(
    (m) => m.sharingEnabled && typeof m.latitude === 'number' && typeof m.longitude === 'number'
  );

  const poiSearchAnchor = currentCoords
    ? { lat: currentCoords.lat, lng: currentCoords.lng }
    : visibleMembers[0]
    ? { lat: visibleMembers[0].latitude!, lng: visibleMembers[0].longitude! }
    : { lat: 13.0827, lng: 80.2707 };

  const handleUsePoiAsSafeZone = (poi: PoiSearchResult) => {
    setPickedCenter({ lat: poi.lat, lng: poi.lng });
    setFocusCoords({ lat: poi.lat, lng: poi.lng });
    setZoneName(poi.name.slice(0, 80));
    setZoneSearch(poi.address || poi.name);
    if (poi.primaryType?.includes('hospital') || poi.primaryType?.includes('doctor')) {
      setZoneCategory('hospital');
    } else if (poi.primaryType?.includes('school')) {
      setZoneCategory('school');
    } else if (poi.primaryType?.includes('university')) {
      setZoneCategory('college');
    } else {
      setZoneCategory('custom');
    }
    setZoneError(null);
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCoords = pickedCenter || currentCoords;
    if (!zoneName.trim()) {
      setZoneError('Please enter a name for this Safe Zone.');
      return;
    }
    if (!targetCoords) {
      setZoneError('Click on the map, search an address, or enable GPS to pick a center point.');
      return;
    }

    setBusy(true);
    setZoneError(null);
    try {
      await createSafeZone({
        userId: profile.uid,
        name: zoneName,
        category: zoneCategory,
        latitude: targetCoords.lat,
        longitude: targetCoords.lng,
        radiusMeters: zoneRadius,
        notifyArrival,
        notifyDeparture,
      });
      setZoneName('');
      setZoneSearch('');
      setPickedCenter(null);
    } catch (err: unknown) {
      setZoneError(err instanceof Error ? err.message : 'Failed to create Safe Zone.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-sky-900/50">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance text-[#0F172A] dark:text-white">
            {isTa ? 'நேரடி வரைபடம் & பாதுகாப்பு மண்டலங்கள்' : 'Live Family Map & Safe Zones'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'அனுமதிக்கப்பட்ட குடும்ப உறுப்பினர்களின் இருப்பிடம், நேரடி போக்குவரத்து நெரிசல் மற்றும் பாதுகாப்பு மண்டலங்களைக் காண்க.'
              : 'Track permitted family pins, visualize live road congestion, and configure geofenced Safe Zones.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleTraffic}
            aria-pressed={showTraffic}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showTraffic
                ? 'ts-btn-primary border-transparent text-white'
                : 'bg-white dark:bg-[#0C1532] border-slate-200 dark:border-sky-900/50 text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-sky-950/40'
            }`}
          >
            <TrafficCone className={`w-4 h-4 ${showTraffic ? 'text-[#F59E0B]' : 'text-[#0EA5E9]'}`} />
            {isTa
              ? showTraffic
                ? 'போக்குவரத்து: இயக்கம்'
                : 'போக்குவரத்து அடுக்கு'
              : showTraffic
              ? 'Live Traffic: On'
              : 'Live Traffic'}
          </button>

          <button
            type="button"
            onClick={onRequestGps}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-4 h-4 text-[#0EA5E9]" />
            {permissionState === 'granted' ? 'Refresh GPS' : 'Enable GPS'}
          </button>

          {myMember?.sharingEnabled ? (
            <button
              type="button"
              onClick={() => onToggleSharing(false, 'off')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Stop Sharing
            </button>
          ) : (
            <button
              type="button"
              disabled={!activeGroup}
              onClick={() => onToggleSharing(true, '1h')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Radio className="w-4 h-4" />
              Share Location (1h)
            </button>
          )}
        </div>
      </div>

      {/* Map + Safe Zone Builder Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 min-w-0 space-y-3">
          <PoiSearchBar
            searchAnchor={poiSearchAnchor}
            hasUserGps={Boolean(currentCoords)}
            language={language}
            results={poiResults}
            selectedPoiId={selectedPoiId}
            onResultsChange={(next) => {
              setPoiResults(next);
              setSelectedPoiId(next[0]?.id ?? null);
            }}
            onSelectPoi={(poi) => {
              setSelectedPoiId(poi.id);
              setFocusCoords({ lat: poi.lat, lng: poi.lng });
            }}
            onUseAsSafeZone={handleUsePoiAsSafeZone}
            onClear={() => {
              setPoiResults([]);
              setSelectedPoiId(null);
            }}
            onRequestGps={onRequestGps}
          />

          {/* Map Layers & Congestion Legend Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTraffic}
                aria-pressed={showTraffic}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showTraffic
                    ? 'ts-btn-primary text-white'
                    : 'bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-sky-950/50'
                }`}
              >
                <TrafficCone className="w-3.5 h-3.5" />
                {isTa ? 'போக்குவரத்து நெரிசல்' : 'Traffic Congestion'}
              </button>

              {currentCoords && (
                <button
                  type="button"
                  onClick={() => setFocusCoords({ lat: currentCoords.lat, lng: currentCoords.lng })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-sky-950/50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5 text-[#0EA5E9]" />
                  {isTa ? 'என் இடம்' : 'Center on Me'}
                </button>
              )}
            </div>

            {showTraffic ? (
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#64748B] dark:text-slate-300">
                <span className="text-[#0F172A] dark:text-slate-200 font-semibold">
                  {isTa ? 'நெரிசல் நிலை:' : 'Congestion:'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#16A34A]" aria-hidden="true" />
                  {isTa ? 'சீராக உள்ளது' : 'Fast'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#F59E0B]" aria-hidden="true" />
                  {isTa ? 'மிதமானது' : 'Moderate'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#EF4444]" aria-hidden="true" />
                  {isTa ? 'அதிகம்' : 'Heavy'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#991B1B]" aria-hidden="true" />
                  {isTa ? 'கடுமையானது' : 'Severe'}
                </span>
              </div>
            ) : (
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa
                  ? 'பாதுகாப்பான பயணத்திற்கு நேரடி போக்குவரத்தை இயக்கவும்.'
                  : 'Toggle Traffic Congestion to inspect road conditions before traveling.'}
              </span>
            )}
          </div>

          <SafeCircleMap
            currentCoords={currentCoords}
            currentUid={profile.uid}
            currentUserName={profile.fullName}
            currentUserPhotoURL={profile.photoURL}
            members={members}
            safeZones={safeZones}
            poiResults={poiResults}
            selectedPoiId={selectedPoiId}
            onSelectPoi={(poi) => {
              setSelectedPoiId(poi?.id ?? null);
              if (poi) {
                setFocusCoords({ lat: poi.lat, lng: poi.lng });
              }
            }}
            onCreateSafeZoneFromPoi={handleUsePoiAsSafeZone}
            routeOrigin={
              activeJourney &&
              typeof activeJourney.startLat === 'number' &&
              typeof activeJourney.startLng === 'number'
                ? { lat: activeJourney.startLat, lng: activeJourney.startLng }
                : null
            }
            routeDestination={
              activeJourney &&
              typeof activeJourney.destLat === 'number' &&
              typeof activeJourney.destLng === 'number'
                ? { lat: activeJourney.destLat, lng: activeJourney.destLng }
                : null
            }
            onMapClickPick={(coords) => setPickedCenter(coords)}
            pickedCenter={pickedCenter}
            focusCoords={focusCoords}
            showTraffic={showTraffic}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-slate-400 px-1">
            <span>
              Tip: Click anywhere on the map to choose a Safe Zone center point, or click a family pin below to focus.
            </span>
            <span className="font-mono tabular-nums">
              {currentCoords
                ? `GPS: ${formatCoords(currentCoords.lat, currentCoords.lng)} (±${Math.round(
                    currentCoords.accuracy || 0
                  )}m)`
                : `GPS: ${permissionState}`}
            </span>
          </div>

          {/* Family Marker Strip (click any member pin to pan the map) */}
          {(visibleMembers.length > 0 || currentCoords) && (
            <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold">
                  {isTa ? 'வரைபடத்தில் உள்ள குடும்ப உறுப்பினர்கள்' : 'Active Map Pins'}
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> You
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> Live
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" /> Stale
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#DC2626]" /> SOS
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {currentCoords &&
                  !visibleMembers.some((m) => m.uid === profile.uid) && (
                    <button
                      type="button"
                      onClick={() =>
                        setFocusCoords({ lat: currentCoords.lat, lng: currentCoords.lng })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:border-[#0EA5E9] bg-slate-50 dark:bg-[#081028] transition-colors cursor-pointer"
                    >
                      <MemberStripAvatar
                        name={profile.fullName}
                        photoURL={profile.photoURL}
                        ringColor="#2563EB"
                      />
                      <div className="text-left">
                        <p className="text-xs font-semibold leading-tight">
                          {profile.fullName} (You)
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">
                          Device GPS · Private
                          {deviceBattery ? ` · ${formatBatteryStatus(deviceBattery.level, deviceBattery.charging)}` : ''}
                        </p>
                      </div>
                    </button>
                  )}

                {visibleMembers.map((m) => {
                  const isSelf = m.uid === profile.uid;
                  const freshness = classifyLocationFreshness(
                    m.locationUpdatedAt,
                    m.sharingEnabled
                  );
                  const battLevel = isSelf && deviceBattery ? deviceBattery.level : m.batteryLevel;
                  const battCharging = isSelf && deviceBattery ? deviceBattery.charging : m.batteryCharging;
                  const battLabel = formatBatteryStatus(battLevel, battCharging);
                  const lowBatt = isLowBattery(battLevel, battCharging);
                  const ringColor =
                    m.safetyStatus === 'sos'
                      ? '#DC2626'
                      : isSelf
                      ? '#2563EB'
                      : freshness === 'live'
                      ? '#16A34A'
                      : '#F59E0B';
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() =>
                        setFocusCoords({ lat: m.latitude!, lng: m.longitude! })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:border-[#0EA5E9] bg-slate-50 dark:bg-[#081028] transition-colors cursor-pointer"
                    >
                      <MemberStripAvatar
                        name={m.displayName}
                        photoURL={m.photoURL}
                        ringColor={ringColor}
                      />
                      <div className="text-left">
                        <p className="text-xs font-semibold leading-tight">
                          {m.displayName} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 capitalize tabular-nums flex items-center gap-1">
                          <span>
                            {m.safetyStatus === 'sos' ? 'SOS Active' : freshness} ·{' '}
                            {formatRelativeTime(m.locationUpdatedAt)}
                          </span>
                          {battLabel && (
                            <span
                              className={`inline-flex items-center gap-0.5 font-semibold ${
                                lowBatt
                                  ? 'text-[#DC2626]'
                                  : battCharging
                                  ? 'text-[#16A34A]'
                                  : ''
                              }`}
                            >
                              {' · '}
                              {lowBatt ? (
                                <BatteryWarning className="w-3 h-3" />
                              ) : battCharging ? (
                                <BatteryCharging className="w-3 h-3" />
                              ) : (
                                <Battery className="w-3 h-3" />
                              )}
                              {battLabel}
                            </span>
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Safe Zone Creator & List */}
        <div className="lg:col-span-4 min-w-0 space-y-5">
          <form
            onSubmit={(e) => void handleCreateZone(e)}
            className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#0EA5E9]" />
              <h2 className="font-display text-base font-bold">Create Safe Zone</h2>
            </div>

            <PlaceAutocompleteInput
              id="safezone-search"
              label="Search Address (optional)"
              value={zoneSearch}
              onChange={setZoneSearch}
              placeholder="Search Home, College, Office..."
              onPlaceSelected={(place) => {
                setPickedCenter({ lat: place.lat, lng: place.lng });
                if (!zoneName) {
                  setZoneName(place.label.split(',')[0].slice(0, 60));
                }
              }}
            />

            <div>
              <label htmlFor="zone-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Zone Name
              </label>
              <input
                id="zone-name"
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="e.g., Anna University Campus"
                maxLength={80}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="zone-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Category
                </label>
                <select
                  id="zone-cat"
                  value={zoneCategory}
                  onChange={(e) => setZoneCategory(e.target.value as SafeZoneCategory)}
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                >
                  <option value="home">Home</option>
                  <option value="college">College</option>
                  <option value="school">School</option>
                  <option value="office">Office</option>
                  <option value="hospital">Hospital</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label htmlFor="zone-radius" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Radius ({zoneRadius}m)
                </label>
                <input
                  id="zone-radius"
                  type="range"
                  min={100}
                  max={2000}
                  step={50}
                  value={zoneRadius}
                  onChange={(e) => setZoneRadius(Number(e.target.value))}
                  className="w-full mt-2 accent-[#0EA5E9]"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyArrival}
                  onChange={(e) => setNotifyArrival(e.target.checked)}
                  className="rounded text-[#2563EB]"
                />
                Arrival alert
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyDeparture}
                  onChange={(e) => setNotifyDeparture(e.target.checked)}
                  className="rounded text-[#2563EB]"
                />
                Departure alert
              </label>
            </div>

            {pickedCenter && (
              <p className="text-[11px] font-mono text-[#0EA5E9]">
                Pin set: {formatCoords(pickedCenter.lat, pickedCenter.lng)}
              </p>
            )}

            {zoneError && (
              <p className="text-xs text-[#DC2626]">{zoneError}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Save Safe Zone
            </button>
          </form>

          {/* Saved Safe Zones */}
          <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">
              Configured Safe Zones ({safeZones.length})
            </h3>
            {safeZones.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                No safe zones yet. Click on the map or search an address above to add Home, College, or Office.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {safeZones.map((zone) => (
                  <div key={zone.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{zone.name}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 capitalize">
                        {zone.category} · <span className="tabular-nums">{zone.radiusMeters}m</span> ·{' '}
                        {zone.lastInsideState === 'inside'
                          ? 'Inside zone'
                          : zone.lastInsideState === 'outside'
                          ? 'Outside'
                          : 'Awaiting GPS'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void updateSafeZone(zone.id, { isEnabled: !zone.isEnabled })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          zone.isEnabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#16A34A]'
                            : 'bg-slate-100 dark:bg-[#081028] text-slate-500'
                        }`}
                      >
                        {zone.isEnabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteZone(zone)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626] cursor-pointer"
                        aria-label={`Delete ${zone.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-[#64748B] dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-sky-900/40 flex items-start gap-1.5">
              <BellRing className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0EA5E9]" />
              <span>
                Geofence evaluation runs while TrustSphere has active GPS access; background restrictions or battery saver modes on mobile OSes can delay arrival/departure checks.
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Sharing History Snapshot */}
      {myMember && (
        <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <MapPin className="w-5 h-5 text-[#0EA5E9]" />
            <div>
              <p className="text-sm font-semibold">
                Your Sharing Session: {myMember.sharingEnabled ? `Active (${myMember.sharingDuration})` : 'Stopped'}
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                Last position update: {formatRelativeTime(myMember.locationUpdatedAt)}
                {deviceBattery
                  ? ` · Battery: ${formatBatteryStatus(deviceBattery.level, deviceBattery.charging)}`
                  : typeof myMember.batteryLevel === 'number'
                  ? ` · Battery: ${formatBatteryStatus(myMember.batteryLevel, myMember.batteryCharging)}`
                  : ''}
              </p>
            </div>
          </div>
          {activeGroup && (
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              Visible to members of {activeGroup.groupName} only
            </span>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteZone)}
        title="Delete Safe Zone?"
        description={`Remove "${pendingDeleteZone?.name}"? Arrival and departure alerts for this location will stop.`}
        confirmLabel="Delete Zone"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteZone) {
            void deleteSafeZone(pendingDeleteZone.id);
            setPendingDeleteZone(null);
          }
        }}
        onCancel={() => setPendingDeleteZone(null)}
      />
    </div>
  );
};
