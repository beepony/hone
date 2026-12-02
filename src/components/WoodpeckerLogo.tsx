import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';

interface WoodpeckerLogoProps {
  size?: number;
  className?: string;
}

const WOODPECKER_PATH =
  'M14.2 5.4 C18.4 4.8 23.6 5.4 27.6 7.0 C30.2 8.1 31.6 9.8 32.0 11.5 L40.4 11.8 L31.6 15.2 C30.8 16.4 30.0 17.4 29.8 18.6 C31.2 22.0 30.4 27.0 26.4 31.2 C22.4 35.4 15.8 37.6 5.8 38.4 C8.6 34.2 10.6 30.2 11.8 26.4 C13.0 22.4 14.8 18.8 18.0 16.0 C19.2 14.8 19.6 13.6 18.8 12.0 C17.8 10.4 16.0 9.4 13.4 8.8 C15.0 7.8 15.4 6.8 14.2 5.4 Z M28.9 11.6 A1.9 1.9 0 1 0 25.1 11.6 A1.9 1.9 0 1 0 28.9 11.6 Z M24.0 18.0 C18.2 19.4 13.8 23.0 11.4 27.6 C16.6 26.6 21.8 23.6 25.0 19.2 Z';

export function WoodpeckerLogo({ size = 26, className = '' }: WoodpeckerLogoProps) {
  const [peckCount, setPeckCount] = useState(0);
  const { t } = useI18n();

  const triggerPeck = () => {
    setPeckCount((count) => count + 1);
  };

  return (
    <button
      type="button"
      onClick={triggerPeck}
      onMouseEnter={triggerPeck}
      aria-label="Hone Woodpecker Logo"
      title={t('header.logoTitle')}
      className={`app-no-drag inline-flex cursor-pointer items-center justify-center rounded-md p-0.5 text-[#18181B] transition hover:opacity-85 dark:text-[#F4F4F5] ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <g
          key={`bird-${peckCount}`}
          className={peckCount > 0 ? 'woodpecker-bird-peck' : ''}
          style={{ transformOrigin: '20px 30px' }}
        >
          <path fill="currentColor" fillRule="evenodd" d={WOODPECKER_PATH} />
        </g>
      </svg>
    </button>
  );
}
