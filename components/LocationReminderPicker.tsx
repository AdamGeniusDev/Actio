import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import MapView, { Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import type { TaskLocation } from '@/types/task.types';
import { placesApi, type PlacePrediction } from '@/lib/api/placesApi';
import { Button } from '@/components/ui/Button';

interface Props {
  initial?: Partial<TaskLocation>;
  onConfirm: (result: TaskLocation) => void;
  onCancel: () => void;
}

const RADIUS_STEPS = [100, 250, 500, 1000, 2000];

function formatAddress(a?: Location.LocationGeocodedAddress) {
  if (!a) return '';
  return [a.name, a.street, a.city, a.country].filter(Boolean).join(', ');
}

export function LocationReminderPicker({ initial, onConfirm, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<React.ComponentRef<typeof MapView>>(null);
  const [marker, setMarker] = useState(
    initial?.latitude && initial?.longitude
      ? { latitude: initial.latitude, longitude: initial.longitude }
      : null
  );
  // Toujours synchrone avec le dernier marker, sans redéclencher la
  // recherche à chaque déplacement du pin — seule la frappe dans le champ
  // doit relancer une recherche, la position sert juste à biaiser les
  // résultats vers ce qui est proche.
  const markerRef = useRef(marker);
  useEffect(() => { markerRef.current = marker; }, [marker]);

  const [label, setLabel] = useState(initial?.label ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlacePrediction[]>([]);
  const [radiusMeters, setRadiusMeters] = useState(initial?.radiusMeters ?? 250);
  const [triggerOn, setTriggerOn] = useState<'arrive' | 'leave'>(initial?.triggerOn ?? 'arrive');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (marker) return;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({});
      setMarker({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    })();
  }, []);

  // Google Places Autocomplete via le backend — remplace l'ancien
  // Location.geocodeAsync, qui ne connaît que des adresses exactes et pas
  // les commerces/lieux-dits.
  useEffect(() => {
    if (query.trim().length < 3) { setResults([]); return; }
    const timeout = setTimeout(async () => {
      setSearching(true);
      try {
        const predictions = await placesApi.autocomplete(query, markerRef.current ?? undefined);
        setResults(predictions);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timeout);
  }, [query]);

  async function handleMapPress(coords: { latitude: number; longitude: number }) {
    setMarker(coords);
    const [rev] = await Location.reverseGeocodeAsync(coords);
    setLabel(formatAddress(rev));
  }

  async function handleSelectResult(prediction: PlacePrediction) {
    setQuery('');
    setResults([]);
    try {
      const details = await placesApi.details(prediction.placeId);
      setMarker({ latitude: details.latitude, longitude: details.longitude });
      setLabel(details.label);
      mapRef.current?.animateToRegion(
        { latitude: details.latitude, longitude: details.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 },
        400
      );
    } catch {
      // Best-effort — la sélection échoue silencieusement, l'utilisateur peut réessayer.
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#080D14' }}>
      <View
        className="flex-row items-center justify-between px-[16px]"
        style={{ paddingTop: insets.top + 12, paddingBottom: 8 }}
      >
        <Text className="font-inter-semibold text-body-m text-text-primary">Choisir un lieu</Text>
        <Pressable onPress={onCancel} hitSlop={8}>
          <X size={20} color="#8BA3BE" strokeWidth={1.8} />
        </Pressable>
      </View>

      <View className="px-[16px]">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Rechercher une adresse ou un lieu..."
          placeholderTextColor="#4A6480"
          className="bg-card border border-subtle rounded-[12px] px-[14px] py-[10px] text-text-primary"
        />
        {searching && <ActivityIndicator style={{ marginTop: 8 }} />}
        {results.map((r) => (
          <Pressable key={r.placeId} onPress={() => handleSelectResult(r)} className="py-[10px] border-b border-subtle">
            <Text className="text-text-secondary">{r.label}</Text>
          </Pressable>
        ))}
      </View>

      <MapView
        ref={mapRef}
        style={{ flex: 1, marginTop: 12 }}
        initialRegion={{
          latitude: marker?.latitude ?? 6.3703,
          longitude: marker?.longitude ?? 2.3912,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
        onPress={(e) => handleMapPress(e.nativeEvent.coordinate)}
      >
        {marker && (
          <>
            <Marker coordinate={marker} draggable onDragEnd={(e) => handleMapPress(e.nativeEvent.coordinate)} />
            <Circle center={marker} radius={radiusMeters} strokeColor="#FF6B1A" fillColor="rgba(255,107,26,0.15)" />
          </>
        )}
      </MapView>

      <View className="px-[16px] py-[16px] gap-[14px] bg-background border-t border-subtle">
        <View>
          <Text className="text-label text-text-muted uppercase mb-[8px]">Rayon</Text>
          <View className="flex-row gap-[8px]">
            {RADIUS_STEPS.map((r) => (
              <Pressable
                key={r}
                onPress={() => setRadiusMeters(r)}
                className="px-[12px] py-[6px] rounded-full border"
                style={{
                  borderColor: radiusMeters === r ? '#FF6B1A' : '#1E3048',
                  backgroundColor: radiusMeters === r ? 'rgba(255,107,26,0.12)' : 'transparent',
                }}
              >
                <Text style={{ color: radiusMeters === r ? '#FF6B1A' : '#8BA3BE' }}>
                  {r < 1000 ? `${r}m` : `${r / 1000}km`}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View>
          <Text className="text-label text-text-muted uppercase mb-[8px]">Déclencheur</Text>
          <View className="flex-row gap-[8px]">
            {(['arrive', 'leave'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => setTriggerOn(t)}
                className="flex-1 py-[10px] rounded-[10px] items-center border"
                style={{ borderColor: triggerOn === t ? '#FF6B1A' : '#1E3048' }}
              >
                <Text style={{ color: triggerOn === t ? '#FF6B1A' : '#8BA3BE' }}>
                  {t === 'arrive' ? 'En arrivant' : 'En partant'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View className="flex-row gap-[10px] mt-[6px]">
          <View className="flex-1">
            <Button label="Annuler" variant="secondary" fullWidth onPress={onCancel} />
          </View>
          <View className="flex-1">
            <Button
              label="Valider"
              variant="primary"
              fullWidth
              disabled={!marker}
              onPress={() => marker && onConfirm({ latitude: marker.latitude, longitude: marker.longitude, radiusMeters, label, triggerOn })}
            />
          </View>
        </View>
      </View>
    </View>
  );
}