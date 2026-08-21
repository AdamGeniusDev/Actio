import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import {
  BottomSheetModal, BottomSheetBackdrop, BottomSheetScrollView, BottomSheetTextInput,
  BottomSheetFooter, type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Sparkles, X } from 'lucide-react-native';

import { Button } from '@/components/ui/Button';
import { TaskFormBody, type TaskFormValue } from '@/components/tasks/TaskFormBody';
import { useUIStore } from '@/stores/ui.store';
import { useTasksStore } from '@/stores/tasks.store';

const DEFAULT_FORM: TaskFormValue = {
  alertMode:     'time',
  iconType:      'checklist',
  date:          dayjs().add(1, 'hour').startOf('hour'),
  category:      'work',
  priority:      'medium',
  recurrence:    null,
  garantEnabled: false,
  garantId:      undefined,
  location:      undefined,
  action:        undefined,
};

export function TaskCreationSheet() {
  const { t }    = useTranslation('task');
  const router   = useRouter();
  const insets   = useSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);

  const taskSheetOpen  = useUIStore((s) => s.taskSheetOpen);
  const taskDraft      = useUIStore((s) => s.taskDraft);
  const closeTaskSheet = useUIStore((s) => s.closeTaskSheet);
  const addTask        = useTasksStore((s) => s.addTask);

  const titleRef  = useRef('');
  const formRef   = useRef<TaskFormValue>(DEFAULT_FORM);
  const [form, setForm] = useState<TaskFormValue>(DEFAULT_FORM);
  formRef.current = form;

  const [openKey, setOpenKey] = useState(0);

  const handleFormChange = useCallback(
    (patch: Partial<TaskFormValue>) => setForm((f) => ({ ...f, ...patch })),
    [],
  );

  useEffect(() => {
    if (!taskSheetOpen) return;
    if (taskDraft) {
      titleRef.current = taskDraft.title ?? '';
      const draftForm: TaskFormValue = {
        // Un brouillon issu de l'IA ne détecte jamais de lieu — inféré via la
        // présence de location, faute de reminderMode sur le type DetectedTask.
        alertMode:     taskDraft.location ? 'location' : 'time',
        iconType:      taskDraft.iconType ?? 'checklist',
        date:          taskDraft.scheduledAt ? dayjs(taskDraft.scheduledAt) : dayjs().add(1, 'hour').startOf('hour'),
        category:      taskDraft.category ?? 'work',
        priority:      taskDraft.priority ?? 'medium',
        garantEnabled: !!taskDraft.garantId,
        garantId:      taskDraft.garantId,
        location:      taskDraft.location,
        action:        taskDraft.action,
      };
      setForm(draftForm);
      formRef.current = draftForm;
    } else {
      titleRef.current = '';
    }
    setOpenKey((k) => k + 1);
    sheetRef.current?.present();
  }, [taskSheetOpen, taskDraft]);

  function handleDismiss() {
    titleRef.current = '';
    setForm(DEFAULT_FORM);
    formRef.current = DEFAULT_FORM;
    closeTaskSheet();
  }

  const handleCreate = useCallback(() => {
    const trimmed = titleRef.current.trim();
    if (!trimmed) return;
    const f = formRef.current;
    addTask({
      title:        trimmed,
      category:     f.category,
      iconType:     f.iconType,
      priority:     f.priority,
      reminderMode: f.alertMode,
      scheduledAt:  f.alertMode === 'time' ? f.date.toISOString() : undefined,
      garantId:     f.garantEnabled ? f.garantId : undefined,
      location:     f.alertMode === 'location' ? f.location : undefined,
      action:       f.iconType === 'call' ? f.action : undefined,
      recurrence:   f.alertMode === 'time' ? (f.recurrence ?? undefined) : undefined,
    });
    titleRef.current = '';
    setForm(DEFAULT_FORM);
    formRef.current = DEFAULT_FORM;
    sheetRef.current?.dismiss();
  }, [addTask]);

  function handleOpenAI() {
    sheetRef.current?.dismiss();
    router.push('/(app)/create' as any);
  }

  const renderFooter = useCallback((props: BottomSheetFooterProps) => (
    <BottomSheetFooter {...props}>
      <View
        className="px-[20px] pt-[14px]"
        style={{
          paddingBottom: insets.bottom + 14,
          borderTopWidth: 1,
          borderTopColor: '#1E3048',
          backgroundColor: '#121E2E',
        }}
      >
        <Button
          label={`✨ ${t('create.submit')}`}
          variant="primary"
          size="l"
          fullWidth
          onPress={handleCreate}
        />
        <Pressable onPress={() => sheetRef.current?.dismiss()} className="items-center mt-[14px]">
          <Text className="font-inter-medium text-body-s text-text-muted">
            {t('create.cancel')}
          </Text>
        </Pressable>
      </View>
    </BottomSheetFooter>
  ), [handleCreate, insets.bottom, t]);

  return (
    <BottomSheetModal
      ref={sheetRef}
      snapPoints={['88%']}
      enableDynamicSizing={false}
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      onDismiss={handleDismiss}
      footerComponent={renderFooter}
      backdropComponent={(props) => (
        <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.5} />
      )}
      backgroundStyle={{ backgroundColor: '#121E2E' }}
      handleIndicatorStyle={{ backgroundColor: '#2A4560' }}
    >
      <BottomSheetScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
      >
        <View className="flex-row items-center justify-between mb-[20px]">
          <Text className="font-space-bold text-display-s text-text-primary">
            {t('create.title')}
          </Text>
          <Pressable onPress={() => sheetRef.current?.dismiss()} hitSlop={8}>
            <X size={20} color="#8BA3BE" strokeWidth={1.8} />
          </Pressable>
        </View>

        <View
          className="flex-row items-center rounded-[14px] px-[16px] mb-[20px]"
          style={{ height: 52, backgroundColor: '#0D1520', borderWidth: 1.5, borderColor: '#1E3048' }}
        >
          <BottomSheetTextInput
            key={openKey}
            defaultValue={titleRef.current}
            onChangeText={(text) => { titleRef.current = text; }}
            placeholder={t('create.titlePlaceholder')}
            placeholderTextColor="#4A6480"
            style={{ flex: 1, fontFamily: 'Inter-Regular', fontSize: 15, color: '#F0F6FF' }}
          />
          <Pressable
            onPress={handleOpenAI}
            className="w-[34px] h-[34px] rounded-[10px] items-center justify-center"
            style={{ backgroundColor: 'rgba(255,107,26,0.15)' }}
          >
            <Sparkles size={16} color="#FF6B1A" strokeWidth={2} />
          </Pressable>
        </View>

        <TaskFormBody value={form} onChange={handleFormChange} />

        <View style={{ height: 90 }} />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}