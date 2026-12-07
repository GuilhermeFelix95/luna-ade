import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Cookie,
  History,
  KeyRound,
  MoreVertical,
  Search,
  Star,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useToast } from "@/contexts/toast-context";
import {
  getDesktopHost,
  type DesktopBrowserBookmark,
  type DesktopBrowserHistoryEntry,
  type DesktopBrowserPasswordSecret,
  type DesktopBrowserPasswordSummary,
  type DesktopBrowserSiteCookie,
} from "@/desktop/host";
import { isPortugueseLocale } from "@/schedules/copy";

export type BrowserDataTab = "bookmarks" | "passwords" | "history" | "cookies";

export const LOGIN_SUBMIT_PREFIX = "__LUNA_LOGIN_SUBMIT__:";

export const LOGIN_SUBMIT_SCRIPT = `(() => {
  if (window.__lunaLoginHooked) return;
  window.__lunaLoginHooked = true;
  document.addEventListener("submit", (event) => {
    try {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const pwInput = form.querySelector('input[type="password"]');
      if (!(pwInput instanceof HTMLInputElement) || !pwInput.value) return;
      const userInput = form.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="login" i], input[name*="email" i]');
      const username = userInput instanceof HTMLInputElement ? userInput.value : "";
      console.debug(${JSON.stringify(LOGIN_SUBMIT_PREFIX)} + JSON.stringify({
        url: location.href,
        username,
        password: pwInput.value,
      }));
    } catch {}
  }, true);
})();`;

export function parseLoginSubmitConsoleMessage(message: string): PendingPasswordSave | null {
  if (!message.startsWith(LOGIN_SUBMIT_PREFIX)) return null;
  try {
    const parsed = JSON.parse(
      message.slice(LOGIN_SUBMIT_PREFIX.length),
    ) as Partial<PendingPasswordSave>;
    if (typeof parsed.url === "string" && typeof parsed.password === "string" && parsed.password) {
      return {
        url: parsed.url,
        username: typeof parsed.username === "string" ? parsed.username : "",
        password: parsed.password,
      };
    }
  } catch {
    // ignore malformed message
  }
  return null;
}

export function buildAutofillScript(secret: DesktopBrowserPasswordSecret): string {
  const userJson = JSON.stringify(secret.username);
  const passJson = JSON.stringify(secret.password);
  return `(() => {
    const setVal = (el, val) => {
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      if (proto && proto.set) proto.set.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const pw = document.querySelector('input[type="password"]');
    if (pw instanceof HTMLInputElement) {
      setVal(pw, ${passJson});
      const scope = pw.form || document;
      const user = scope.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="login" i], input[name*="email" i]');
      if (user instanceof HTMLInputElement && ${userJson}) {
        setVal(user, ${userJson});
      }
      return true;
    }
    return false;
  })();`;
}

export interface PendingPasswordSave {
  url: string;
  username: string;
  password: string;
}

function getBrowserCopy() {
  if (isPortugueseLocale()) {
    return {
      bookmarkPage: "Salvar nos favoritos",
      removeBookmark: "Remover dos favoritos",
      autofillPassword: "Preencher senha salva",
      moreOptions: "Mais opções do navegador",
      bookmarksBar: "Barra de favoritos",
      bookmarks: "Favoritos",
      passwords: "Senhas",
      history: "Histórico",
      cookiesAndImport: "Cookies e importação",
      findInPage: "Localizar na página",
      findPlaceholder: "Buscar na página...",
      zoomOut: "Diminuir zoom",
      zoomIn: "Aumentar zoom",
      zoomReset: "Restaurar zoom (100%)",
      savePasswordPrompt: (host: string, user: string) =>
        user ? `Salvar senha de "${user}" em ${host}?` : `Salvar senha para ${host}?`,
      save: "Salvar",
      dismiss: "Agora não",
      modalTitle: "Dados do navegador",
      importHtml: "Importar Favoritos (HTML)",
      importCsv: "Importar Senhas (CSV)",
      importCookiesFile: "Importar Cookies (Arquivo)",
      pasteCookiesPlaceholder: "Ou cole cookies em JSON ou Netscape (cookies.txt)...",
      importPastedCookies: "Importar texto",
      clearHistory: "Limpar histórico",
      clearSiteCookies: "Limpar cookies deste site",
      searchHistory: "Filtrar histórico...",
      emptyBookmarks: "Nenhum favorito salvo.",
      emptyPasswords: "Nenhuma senha salva.",
      emptyHistory: "Histórico vazio.",
      emptyCookies: "Nenhum cookie encontrado para este site.",
      importedCount: (n: number) => `${n} item(ns) importado(s).`,
      autofilled: "Credenciais preenchidas.",
      passwordSaved: "Senha salva com criptografia.",
      cookiesCleared: (n: number) => `${n} cookie(s) removido(s).`,
    };
  }
  return {
    bookmarkPage: "Bookmark this page",
    removeBookmark: "Remove bookmark",
    autofillPassword: "Autofill saved password",
    moreOptions: "More browser options",
    bookmarksBar: "Bookmarks bar",
    bookmarks: "Bookmarks",
    passwords: "Passwords",
    history: "History",
    cookiesAndImport: "Cookies & import",
    findInPage: "Find in page",
    findPlaceholder: "Find in page...",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    zoomReset: "Reset zoom (100%)",
    savePasswordPrompt: (host: string, user: string) =>
      user ? `Save password for "${user}" on ${host}?` : `Save password for ${host}?`,
    save: "Save",
    dismiss: "Not now",
    modalTitle: "Browser data",
    importHtml: "Import Bookmarks (HTML)",
    importCsv: "Import Passwords (CSV)",
    importCookiesFile: "Import Cookies (File)",
    pasteCookiesPlaceholder: "Or paste cookies as JSON or Netscape (cookies.txt)...",
    importPastedCookies: "Import pasted",
    clearHistory: "Clear history",
    clearSiteCookies: "Clear site cookies",
    searchHistory: "Filter history...",
    emptyBookmarks: "No bookmarks yet.",
    emptyPasswords: "No saved passwords yet.",
    emptyHistory: "History is empty.",
    emptyCookies: "No cookies for this site.",
    importedCount: (n: number) => `Imported ${n} item(s).`,
    autofilled: "Credentials filled.",
    passwordSaved: "Password encrypted and saved.",
    cookiesCleared: (n: number) => `Removed ${n} cookie(s).`,
  };
}

const AccentKeyRound = withUnistyles(KeyRound, (theme) => ({ color: theme.colors.accent }));
const AmberStar = withUnistyles(Star, (theme) => ({
  color: theme.colors.palette.amber[500],
  fill: theme.colors.palette.amber[500],
}));
const MutedStar = withUnistyles(Star, (theme) => ({
  color: theme.colors.foregroundMuted,
  fill: "none",
}));
const MutedBookmark = withUnistyles(Bookmark, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedKeyRound = withUnistyles(KeyRound, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedHistory = withUnistyles(History, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedCookie = withUnistyles(Cookie, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedSearch = withUnistyles(Search, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedZoomOut = withUnistyles(ZoomOut, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedZoomIn = withUnistyles(ZoomIn, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedMoreVertical = withUnistyles(MoreVertical, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedChevronUp = withUnistyles(ChevronUp, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedChevronDown = withUnistyles(ChevronDown, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedX = withUnistyles(X, (theme) => ({ color: theme.colors.foregroundMuted }));
const DestructiveTrash2 = withUnistyles(Trash2, (theme) => ({ color: theme.colors.destructive }));

export function BrowserUrlActions({
  currentUrl,
  isBookmarked,
  matchingPasswords,
  onToggleBookmark,
  onAutofill,
}: {
  currentUrl: string;
  isBookmarked: boolean;
  matchingPasswords: DesktopBrowserPasswordSecret[];
  onToggleBookmark: () => void;
  onAutofill: (secret: DesktopBrowserPasswordSecret) => void;
}): ReactElement | null {
  const copy = getBrowserCopy();
  const hasHttpUrl = /^https?:\/\//i.test(currentUrl);
  const handleFillFirst = useCallback(() => {
    if (matchingPasswords[0]) {
      onAutofill(matchingPasswords[0]);
    }
  }, [matchingPasswords, onAutofill]);

  if (!hasHttpUrl) return null;

  return (
    <View style={styles.urlActions}>
      {matchingPasswords.length > 0 ? (
        <PressHighlight
          onPress={handleFillFirst}
          style={styles.urlActionBtn}
          accessibilityRole="button"
          accessibilityLabel={copy.autofillPassword}
          testID="browser-autofill-password"
        >
          <AccentKeyRound size={14} />
        </PressHighlight>
      ) : null}
      <PressHighlight
        onPress={onToggleBookmark}
        style={styles.urlActionBtn}
        accessibilityRole="button"
        accessibilityLabel={isBookmarked ? copy.removeBookmark : copy.bookmarkPage}
        testID="browser-toggle-bookmark"
      >
        {isBookmarked ? <AmberStar size={14} /> : <MutedStar size={14} />}
      </PressHighlight>
    </View>
  );
}

export function BrowserMoreMenu({
  showBookmarksBar,
  zoomPercent,
  onToggleBookmarksBar,
  onOpenDataModal,
  onOpenFind,
  onZoomChange,
}: {
  showBookmarksBar: boolean;
  zoomPercent: number;
  onToggleBookmarksBar: () => void;
  onOpenDataModal: (tab: BrowserDataTab) => void;
  onOpenFind: () => void;
  onZoomChange: (nextPercent: number) => void;
}): ReactElement {
  const copy = getBrowserCopy();
  const openBookmarks = useCallback(() => onOpenDataModal("bookmarks"), [onOpenDataModal]);
  const openPasswords = useCallback(() => onOpenDataModal("passwords"), [onOpenDataModal]);
  const openHistory = useCallback(() => onOpenDataModal("history"), [onOpenDataModal]);
  const openCookies = useCallback(() => onOpenDataModal("cookies"), [onOpenDataModal]);
  const zoomOut = useCallback(
    () => onZoomChange(Math.max(50, zoomPercent - 10)),
    [onZoomChange, zoomPercent],
  );
  const zoomIn = useCallback(
    () => onZoomChange(Math.min(200, zoomPercent + 10)),
    [onZoomChange, zoomPercent],
  );
  const zoomReset = useCallback(() => onZoomChange(100), [onZoomChange]);

  const bookmarkIcon = useMemo(() => <MutedBookmark size={14} />, []);
  const keyIcon = useMemo(() => <MutedKeyRound size={14} />, []);
  const historyIcon = useMemo(() => <MutedHistory size={14} />, []);
  const cookieIcon = useMemo(() => <MutedCookie size={14} />, []);
  const searchIcon = useMemo(() => <MutedSearch size={14} />, []);
  const zoomOutIcon = useMemo(() => <MutedZoomOut size={14} />, []);
  const zoomInIcon = useMemo(() => <MutedZoomIn size={14} />, []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        style={styles.moreTrigger}
        accessibilityRole="button"
        accessibilityLabel={copy.moreOptions}
        testID="browser-more-menu-trigger"
      >
        <MutedMoreVertical size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" minWidth={220}>
        <DropdownMenuItem
          leading={bookmarkIcon}
          selected={showBookmarksBar}
          onSelect={onToggleBookmarksBar}
        >
          {copy.bookmarksBar}
        </DropdownMenuItem>
        <DropdownMenuItem leading={bookmarkIcon} onSelect={openBookmarks}>
          {copy.bookmarks}
        </DropdownMenuItem>
        <DropdownMenuItem leading={keyIcon} onSelect={openPasswords}>
          {copy.passwords}
        </DropdownMenuItem>
        <DropdownMenuItem leading={historyIcon} onSelect={openHistory}>
          {copy.history}
        </DropdownMenuItem>
        <DropdownMenuItem leading={cookieIcon} onSelect={openCookies}>
          {copy.cookiesAndImport}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem leading={searchIcon} onSelect={onOpenFind}>
          {copy.findInPage}
        </DropdownMenuItem>
        <DropdownMenuItem leading={zoomInIcon} onSelect={zoomIn}>
          {`${copy.zoomIn} (${zoomPercent}%)`}
        </DropdownMenuItem>
        <DropdownMenuItem leading={zoomOutIcon} onSelect={zoomOut}>
          {copy.zoomOut}
        </DropdownMenuItem>
        {zoomPercent !== 100 ? (
          <DropdownMenuItem onSelect={zoomReset}>{copy.zoomReset}</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BrowserBookmarksBar({
  bookmarks,
  onNavigate,
}: {
  bookmarks: DesktopBrowserBookmark[];
  onNavigate: (url: string) => void;
}): ReactElement | null {
  if (bookmarks.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bookmarksBar}
      contentContainerStyle={styles.bookmarksBarContent}
    >
      {bookmarks.slice(0, 20).map((bm) => (
        <BookmarkChip key={bm.id} bookmark={bm} onNavigate={onNavigate} />
      ))}
    </ScrollView>
  );
}

function BookmarkChip({
  bookmark,
  onNavigate,
}: {
  bookmark: DesktopBrowserBookmark;
  onNavigate: (url: string) => void;
}) {
  const handlePress = useCallback(() => onNavigate(bookmark.url), [bookmark.url, onNavigate]);
  return (
    <PressHighlight onPress={handlePress} style={styles.bookmarkChip} accessibilityRole="button">
      <Text style={styles.bookmarkChipText} numberOfLines={1}>
        {bookmark.title}
      </Text>
    </PressHighlight>
  );
}

export function BrowserFindBar({
  onFind,
  onClose,
}: {
  onFind: (text: string, forward: boolean) => void;
  onClose: () => void;
}): ReactElement {
  const copy = getBrowserCopy();
  const [query, setQuery] = useState("");
  const handleChange = useCallback(
    (text: string) => {
      setQuery(text);
      onFind(text, true);
    },
    [onFind],
  );
  const handleNext = useCallback(() => onFind(query, true), [onFind, query]);
  const handlePrev = useCallback(() => onFind(query, false), [onFind, query]);

  return (
    <View style={styles.findBar} testID="browser-find-bar">
      <View style={styles.findInputWrap}>
        <FormTextInput
          size="sm"
          initialValue={query}
          onChangeText={handleChange}
          placeholder={copy.findPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={handleNext}
        />
      </View>
      <PressHighlight onPress={handlePrev} style={styles.findBtn} accessibilityRole="button">
        <MutedChevronUp size={14} />
      </PressHighlight>
      <PressHighlight onPress={handleNext} style={styles.findBtn} accessibilityRole="button">
        <MutedChevronDown size={14} />
      </PressHighlight>
      <PressHighlight onPress={onClose} style={styles.findBtn} accessibilityRole="button">
        <MutedX size={14} />
      </PressHighlight>
    </View>
  );
}

export function BrowserSavePasswordBanner({
  pending,
  onSave,
  onDismiss,
}: {
  pending: PendingPasswordSave;
  onSave: () => void;
  onDismiss: () => void;
}): ReactElement {
  const copy = getBrowserCopy();
  let host = pending.url;
  try {
    host = new URL(pending.url).host;
  } catch {
    // keep raw url
  }
  return (
    <View style={styles.savePasswordBanner} testID="browser-save-password-banner">
      <Text style={styles.savePasswordText} numberOfLines={1}>
        {copy.savePasswordPrompt(host, pending.username)}
      </Text>
      <View style={styles.savePasswordActions}>
        <Button size="sm" variant="secondary" onPress={onDismiss}>
          {copy.dismiss}
        </Button>
        <Button size="sm" variant="default" onPress={onSave}>
          {copy.save}
        </Button>
      </View>
    </View>
  );
}

export function BrowserDataModal({
  visible,
  initialTab,
  partition,
  currentUrl,
  bookmarks,
  onBookmarksChange,
  onNavigate,
  onClose,
}: {
  visible: boolean;
  initialTab: BrowserDataTab;
  partition: string;
  currentUrl: string;
  bookmarks: DesktopBrowserBookmark[];
  onBookmarksChange: (next: DesktopBrowserBookmark[]) => void;
  onNavigate: (url: string) => void;
  onClose: () => void;
}): ReactElement | null {
  const copy = getBrowserCopy();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<BrowserDataTab>(initialTab);
  const [passwords, setPasswords] = useState<DesktopBrowserPasswordSummary[]>([]);
  const [history, setHistory] = useState<DesktopBrowserHistoryEntry[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [cookies, setCookies] = useState<DesktopBrowserSiteCookie[]>([]);
  const [pastedCookies, setPastedCookies] = useState("");

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
    }
  }, [initialTab, visible]);

  const reloadData = useCallback(async () => {
    const bridge = getDesktopHost()?.browser;
    if (!bridge) return;
    const [bms, pws, hist, cks] = await Promise.all([
      bridge.listBookmarks?.() ?? [],
      bridge.listPasswords?.() ?? [],
      bridge.listHistory?.(historyQuery) ?? [],
      bridge.listCookies?.({ partition, url: currentUrl }) ?? [],
    ]);
    onBookmarksChange(bms);
    setPasswords(pws);
    setHistory(hist);
    setCookies(cks);
  }, [currentUrl, historyQuery, onBookmarksChange, partition]);

  useEffect(() => {
    if (visible) {
      void reloadData();
    }
  }, [reloadData, visible]);

  const handleImportFile = useCallback(
    async (kind: "bookmarks" | "passwords" | "cookies") => {
      const bridge = getDesktopHost()?.browser;
      if (!bridge?.pickImportFile) return;
      const picked = await bridge.pickImportFile(kind);
      if (!picked) return;
      if (kind === "bookmarks" && bridge.importBookmarksHtml) {
        const res = await bridge.importBookmarksHtml(picked.content);
        toast.show(copy.importedCount(res.imported), { variant: "success" });
      } else if (kind === "passwords" && bridge.importPasswordsCsv) {
        const res = await bridge.importPasswordsCsv(picked.content);
        toast.show(copy.importedCount(res.imported), { variant: "success" });
      } else if (kind === "cookies" && bridge.importCookies) {
        const res = await bridge.importCookies({ partition, raw: picked.content });
        toast.show(copy.importedCount(res.imported), { variant: "success" });
      }
      await reloadData();
    },
    [copy, partition, reloadData, toast],
  );

  const handleImportPastedCookies = useCallback(async () => {
    const bridge = getDesktopHost()?.browser;
    if (!bridge?.importCookies || !pastedCookies.trim()) return;
    const res = await bridge.importCookies({ partition, raw: pastedCookies });
    toast.show(copy.importedCount(res.imported), { variant: "success" });
    setPastedCookies("");
    await reloadData();
  }, [copy, partition, pastedCookies, reloadData, toast]);

  const handleClearHistory = useCallback(async () => {
    await getDesktopHost()?.browser?.clearHistory?.();
    await reloadData();
  }, [reloadData]);

  const handleClearCookies = useCallback(async () => {
    const bridge = getDesktopHost()?.browser;
    if (!bridge?.clearSiteCookies) return;
    const count = await bridge.clearSiteCookies({ partition, url: currentUrl });
    toast.show(copy.cookiesCleared(count), { variant: "success" });
    await reloadData();
  }, [copy, currentUrl, partition, reloadData, toast]);

  const handleRemoveBookmark = useCallback(
    (id: string) => {
      void (async () => {
        const next = await getDesktopHost()?.browser?.removeBookmark?.(id);
        if (next) onBookmarksChange(next);
      })();
    },
    [onBookmarksChange],
  );

  const handleRemovePassword = useCallback((id: string) => {
    void (async () => {
      const next = await getDesktopHost()?.browser?.removePassword?.(id);
      if (next) setPasswords(next);
    })();
  }, []);

  const handleImportBookmarks = useCallback(
    () => void handleImportFile("bookmarks"),
    [handleImportFile],
  );
  const handleImportPasswords = useCallback(
    () => void handleImportFile("passwords"),
    [handleImportFile],
  );
  const handleImportCookies = useCallback(
    () => void handleImportFile("cookies"),
    [handleImportFile],
  );
  const handleClearHistoryPress = useCallback(
    () => void handleClearHistory(),
    [handleClearHistory],
  );
  const handleClearCookiesPress = useCallback(
    () => void handleClearCookies(),
    [handleClearCookies],
  );
  const handleImportPastedCookiesPress = useCallback(
    () => void handleImportPastedCookies(),
    [handleImportPastedCookies],
  );
  const handleNavigateAndClose = useCallback(
    (url: string) => {
      onNavigate(url);
      onClose();
    },
    [onClose, onNavigate],
  );

  const tabLabels = useMemo<Record<BrowserDataTab, string>>(
    () => ({
      bookmarks: copy.bookmarks,
      passwords: copy.passwords,
      history: copy.history,
      cookies: copy.cookiesAndImport,
    }),
    [copy.bookmarks, copy.cookiesAndImport, copy.history, copy.passwords],
  );

  const header = useMemo<SheetHeader>(() => ({ title: copy.modalTitle }), [copy.modalTitle]);
  if (!visible) return null;

  return (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={header}>
      <View style={styles.modalBody}>
        <View style={styles.tabRow}>
          {(["bookmarks", "passwords", "history", "cookies"] as const).map((tab) => (
            <ModalTabButton
              key={tab}
              tab={tab}
              label={tabLabels[tab]}
              active={activeTab === tab}
              onSelect={setActiveTab}
            />
          ))}
        </View>

        {activeTab === "bookmarks" ? (
          <View style={styles.sectionStack}>
            <Button variant="outline" size="sm" leftIcon={Upload} onPress={handleImportBookmarks}>
              {copy.importHtml}
            </Button>
            {bookmarks.length === 0 ? (
              <Text style={styles.emptyText}>{copy.emptyBookmarks}</Text>
            ) : (
              bookmarks.map((bm) => (
                <DataItemRow
                  key={bm.id}
                  itemId={bm.id}
                  itemUrl={bm.url}
                  title={bm.title}
                  subtitle={bm.url}
                  onPressUrl={handleNavigateAndClose}
                  onDeleteId={handleRemoveBookmark}
                />
              ))
            )}
          </View>
        ) : null}

        {activeTab === "passwords" ? (
          <View style={styles.sectionStack}>
            <Button variant="outline" size="sm" leftIcon={Upload} onPress={handleImportPasswords}>
              {copy.importCsv}
            </Button>
            {passwords.length === 0 ? (
              <Text style={styles.emptyText}>{copy.emptyPasswords}</Text>
            ) : (
              passwords.map((pw) => (
                <DataItemRow
                  key={pw.id}
                  itemId={pw.id}
                  title={pw.origin}
                  subtitle={pw.username || pw.url}
                  onDeleteId={handleRemovePassword}
                />
              ))
            )}
          </View>
        ) : null}

        {activeTab === "history" ? (
          <View style={styles.sectionStack}>
            <View style={styles.historyControls}>
              <View style={styles.historySearchWrap}>
                <FormTextInput
                  size="sm"
                  initialValue={historyQuery}
                  onChangeText={setHistoryQuery}
                  placeholder={copy.searchHistory}
                />
              </View>
              <Button variant="secondary" size="sm" onPress={handleClearHistoryPress}>
                {copy.clearHistory}
              </Button>
            </View>
            {history.length === 0 ? (
              <Text style={styles.emptyText}>{copy.emptyHistory}</Text>
            ) : (
              history
                .slice(0, 50)
                .map((item) => (
                  <DataItemRow
                    key={item.id}
                    itemUrl={item.url}
                    title={item.title}
                    subtitle={item.url}
                    onPressUrl={handleNavigateAndClose}
                  />
                ))
            )}
          </View>
        ) : null}

        {activeTab === "cookies" ? (
          <View style={styles.sectionStack}>
            <View style={styles.cookieActions}>
              <Button variant="outline" size="sm" leftIcon={Upload} onPress={handleImportCookies}>
                {copy.importCookiesFile}
              </Button>
              {/^https?:\/\//i.test(currentUrl) ? (
                <Button variant="secondary" size="sm" onPress={handleClearCookiesPress}>
                  {copy.clearSiteCookies}
                </Button>
              ) : null}
            </View>
            <FormTextInput
              size="sm"
              initialValue={pastedCookies}
              onChangeText={setPastedCookies}
              placeholder={copy.pasteCookiesPlaceholder}
              multiline
              numberOfLines={3}
            />
            {pastedCookies.trim() ? (
              <Button variant="default" size="sm" onPress={handleImportPastedCookiesPress}>
                {copy.importPastedCookies}
              </Button>
            ) : null}
            {cookies.length === 0 ? (
              <Text style={styles.emptyText}>{copy.emptyCookies}</Text>
            ) : (
              cookies
                .slice(0, 40)
                .map((ck) => (
                  <DataItemRow
                    key={`${ck.domain}:${ck.path}:${ck.name}`}
                    title={ck.name}
                    subtitle={`${ck.domain}${ck.path}`}
                  />
                ))
            )}
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function ModalTabButton({
  tab,
  label,
  active,
  onSelect,
}: {
  tab: BrowserDataTab;
  label: string;
  active: boolean;
  onSelect: (tab: BrowserDataTab) => void;
}) {
  const handlePress = useCallback(() => onSelect(tab), [onSelect, tab]);
  const tabStyle = useMemo(() => [styles.tabBtn, active && styles.tabBtnActive], [active]);
  return (
    <PressHighlight onPress={handlePress} style={tabStyle} accessibilityRole="button">
      <Text style={[styles.tabBtnText, active && styles.tabBtnTextActive]}>{label}</Text>
    </PressHighlight>
  );
}

function DataItemRow({
  itemId,
  itemUrl,
  title,
  subtitle,
  onPressUrl,
  onDeleteId,
}: {
  itemId?: string;
  itemUrl?: string;
  title: string;
  subtitle: string;
  onPressUrl?: (url: string) => void;
  onDeleteId?: (id: string) => void;
}) {
  const handlePress = useCallback(() => {
    if (onPressUrl && itemUrl) onPressUrl(itemUrl);
  }, [itemUrl, onPressUrl]);

  const handleDelete = useCallback(() => {
    if (onDeleteId && itemId) onDeleteId(itemId);
  }, [itemId, onDeleteId]);

  return (
    <View style={styles.dataRow}>
      {onPressUrl && itemUrl ? (
        <PressHighlight onPress={handlePress} style={styles.dataRowMain} accessibilityRole="button">
          <Text style={styles.dataRowTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.dataRowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </PressHighlight>
      ) : (
        <View style={styles.dataRowMain}>
          <Text style={styles.dataRowTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.dataRowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      )}
      {onDeleteId && itemId ? (
        <PressHighlight onPress={handleDelete} style={styles.deleteBtn} accessibilityRole="button">
          <DestructiveTrash2 size={14} />
        </PressHighlight>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  urlActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingRight: theme.spacing[1],
  },
  urlActionBtn: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.base,
  },
  moreTrigger: {
    padding: theme.spacing[1.5],
    borderRadius: theme.borderRadius.base,
  },
  bookmarksBar: {
    maxHeight: 34,
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  bookmarksBarContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  bookmarkChip: {
    maxWidth: 160,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[0.5],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  bookmarkChipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  findBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1.5],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  findInputWrap: {
    flex: 1,
    maxWidth: 280,
  },
  findBtn: {
    padding: theme.spacing[1.5],
    borderRadius: theme.borderRadius.base,
  },
  savePasswordBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  savePasswordText: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  savePasswordActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  modalBody: {
    gap: theme.spacing[4],
  },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1.5],
  },
  tabBtn: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1.5],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabBtnActive: {
    backgroundColor: theme.colors.surface3,
    borderColor: theme.colors.foreground,
  },
  tabBtnText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  tabBtnTextActive: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  sectionStack: {
    gap: theme.spacing[2],
  },
  historyControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  historySearchWrap: {
    flex: 1,
  },
  cookieActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingVertical: theme.spacing[2],
  },
  dataRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dataRowMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dataRowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  dataRowSubtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  deleteBtn: {
    padding: theme.spacing[1],
  },
}));
