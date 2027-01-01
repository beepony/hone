import { useCallback, useEffect, useRef, useState } from 'react';
import { honeBridge } from '../services/bridge';
import type { UpdateCheckResult, UpdateProgress } from '../types';

const FIRST_CHECK_DELAY_MS = 2500;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function useUpdates(preparingMessage: string) {
  const [appVersion, setAppVersion] = useState('');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const checkingRef = useRef(false);

  const checkUpdates = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setCheckingUpdate(true);
    try {
      const result = await honeBridge.checkForUpdates();
      setUpdateInfo(result);
      if (result.currentVersion) setAppVersion(result.currentVersion);
    } finally {
      checkingRef.current = false;
      setCheckingUpdate(false);
    }
  }, []);

  const installUpdate = useCallback(async () => {
    if (!updateInfo) return;
    const { downloadUrl, assetName, releaseUrl } = updateInfo;
    if (!downloadUrl || !assetName) {
      await honeBridge.openExternal(releaseUrl);
      return;
    }
    setUpdateProgress({ stage: 'downloading', percent: 0, message: preparingMessage });
    await honeBridge.installUpdate({ downloadUrl, assetName });
  }, [preparingMessage, updateInfo]);

  useEffect(() => {
    void honeBridge.getAppVersion().then(setAppVersion);
    const firstCheck = window.setTimeout(() => void checkUpdates(), FIRST_CHECK_DELAY_MS);
    const periodicCheck = window.setInterval(() => void checkUpdates(), CHECK_INTERVAL_MS);
    const unsubscribe = honeBridge.onUpdateProgress(setUpdateProgress);
    return () => {
      window.clearTimeout(firstCheck);
      window.clearInterval(periodicCheck);
      unsubscribe();
    };
  }, [checkUpdates]);

  return { appVersion, updateInfo, checkingUpdate, updateProgress, checkUpdates, installUpdate };
}
