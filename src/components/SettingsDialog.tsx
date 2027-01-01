import type { ComponentProps } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { Modal } from './Modal';
import { SettingsView } from './SettingsView';

export function SettingsDialog({
  onClose,
  ...settings
}: ComponentProps<typeof SettingsView> & { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal
      id="settings-dialog"
      title={t('header.settingsDialogTitle')}
      closeLabel={t('header.closeSettingsAria')}
      closeTitle={t('header.closeSettingsTitle')}
      maxWidthClass="max-w-[880px]"
      onClose={onClose}
    >
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <SettingsView {...settings} />
      </div>
    </Modal>
  );
}
