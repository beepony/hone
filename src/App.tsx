import { Dashboard } from './components/Dashboard';
import { HonePanel } from './components/HonePanel';
import { saveExplanationExpression, useAppState } from './hooks/useAppState';
import { normalizeLocale } from './i18n';
import { I18nProvider } from './i18n/I18nProvider';
import { ThemeProvider, normalizeThemeMode } from './theme/ThemeProvider';

export function App() {
  const isPopover = new URLSearchParams(window.location.search).get('view') === 'popover';
  const appState = useAppState();
  const settings = appState.state?.settings;
  const themeMode = normalizeThemeMode(settings?.theme);

  return (
    <ThemeProvider theme={themeMode}>
      <I18nProvider locale={normalizeLocale(settings?.language)}>
        {isPopover ? (
          <div className="h-screen w-screen p-2.5">
            <HonePanel
              variant="popover"
              savedExpressionKeys={appState.savedExpressionKeys}
              onSaveExpression={saveExplanationExpression}
            />
          </div>
        ) : (
          <Dashboard {...appState} themeMode={themeMode} />
        )}
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
