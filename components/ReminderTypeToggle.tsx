import { View, Text, Pressable } from 'react-native';
import { Clock, MapPin, Lock } from 'lucide-react-native';
import type { TaskReminderMode } from '@/types/task.types';

interface Props {
  value: TaskReminderMode;
  onChange: (mode: TaskReminderMode) => void;
  isPro: boolean;
  onLockedPress?: () => void;
}

export function ReminderTypeToggle({ value, onChange, isPro, onLockedPress }: Props) {
  const options: { mode: TaskReminderMode; label: string; icon: typeof Clock }[] = [
    { mode: 'time', label: 'Heure', icon: Clock },
    { mode: 'location', label: 'Lieu', icon: MapPin },
  ];

  return (
    <View className="flex-row gap-[8px]">
      {options.map(({ mode, label, icon: Icon }) => {
        const locked = mode === 'location' && !isPro;
        const active = value === mode;
        return (
          <Pressable
            key={mode}
            onPress={() => (locked ? onLockedPress?.() : onChange(mode))}
            className="flex-1 flex-row items-center justify-center gap-[6px] py-[10px] rounded-[10px] border"
            style={{
              borderColor: active ? '#FF6B1A' : '#1E3048',
              backgroundColor: active ? 'rgba(255,107,26,0.12)' : 'transparent',
            }}
          >
            {locked ? <Lock size={14} color="#4A6480" /> : <Icon size={14} color={active ? '#FF6B1A' : '#8BA3BE'} />}
            <Text style={{ color: locked ? '#4A6480' : active ? '#FF6B1A' : '#8BA3BE' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}