// アプリ本体
// P1〜P4 時点では動作確認用の画面を仮タブで切り替えて表示する。
// S-01〜S-06 の正式な画面遷移は後続フェーズで実装する。
// キャリブレーション結果は App が保持し、P3(ウィザード)→ P4(練習)へ受け渡す。
import { useEffect, useState } from "react";
import { getAudioContext, isAudioRunning, resumeAudio } from "./audio/audioContext";
import { getReferenceTone } from "./audio/referenceTone";
import { CalibrationDebug } from "./components/CalibrationDebug";
import { CameraDebug } from "./components/CameraDebug";
import { PracticeDebug } from "./components/PracticeDebug";
import { PracticeScreen, type CalibrationInfo } from "./components/PracticeScreen";
import { useMidiDevices } from "./components/useMidiDevices";
import { DEFAULT_SETTINGS } from "./core/constants";
import type { PracticeSettings } from "./core/types";

type DebugTab = "practice-p1" | "camera" | "calibration" | "practice" | "record";

export default function App() {
  const [tab, setTab] = useState<DebugTab>("practice");
  // キャリブレーション結果(F-03: メモリ内のみ保持。保存しない)
  const [calibrationInfo, setCalibrationInfo] = useState<CalibrationInfo | null>(null);
  // 練習の設定(F-07: メモリ内のみ保持)
  const [settings, setSettings] = useState<PracticeSettings>(DEFAULT_SETTINGS);
  // 選んでいる曲(F-13)。練習タブと記録のみタブで共有する。
  // タブを切り替えるたびに先頭の曲に戻ると、実験で違う曲を弾かせる事故になるため。
  // ※ 共有するのは「どの曲か」だけ。判定ログはタブごとに別のまま
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  // MIDI デバイスの選択(F-01)。タブ切替や画面の再マウントで選択が消えないよう App が保持する
  const midi = useMidiDevices();
  // 音を出せる状態か(ブラウザの自動再生制限。false の間は案内を出す)
  const [audioReady, setAudioReady] = useState(false);

  // 参照音(F-08)のための音の準備。
  // AudioContext は起動時に 1 度だけ生成し、resume だけを最初のユーザー操作に紐づける。
  // ※ MIDI メッセージの受信はユーザー操作として扱われないため、画面を一度も触らずに
  //   実鍵盤を弾くと suspended のままで無音になる。それを解除するための導線。
  useEffect(() => {
    getAudioContext(); // 起動時に生成(state は suspended のことがある)
    setAudioReady(isAudioRunning());

    const unlock = () => {
      resumeAudio();
      // resume は非同期なので少し待ってから状態を見る
      setTimeout(() => setAudioReady(isAudioRunning()), 100);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    // 押しっぱなしでタブを離れたときに音が残らないようにする
    const stopAll = () => getReferenceTone().stopAll();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stopAll();
    };
    window.addEventListener("blur", stopAll);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("blur", stopAll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // 見た目は index.css の .app-tab に置いている(横持ちで高さを詰めるため。
  // インラインスタイルは CSS より強く、メディアクエリで上書きできない)
  const tabClass = (active: boolean) => (active ? "app-tab is-active" : "app-tab");

  return (
    // app-shell: 横持ちの大きい画面で、画面の高さを使い切るための足場(index.css の新クエリ)
    <div className="app-shell">
      {/* 音がまだ有効になっていないときの案内(F-08。実鍵盤だけでは解除されないため) */}
      {!audioReady && (
        <div className="audio-notice">
          🔇 音を出すには、画面を一度タップ(クリック)してください
        </div>
      )}
      <div className="app-tabs">
        <button className={tabClass(tab === "practice-p1")} onClick={() => setTab("practice-p1")}>
          P1: 判定エンジン確認
        </button>
        <button className={tabClass(tab === "camera")} onClick={() => setTab("camera")}>
          P2: カメラ確認
        </button>
        <button className={tabClass(tab === "calibration")} onClick={() => setTab("calibration")}>
          P3: キャリブレーション・指特定
        </button>
        <button className={tabClass(tab === "practice")} onClick={() => setTab("practice")}>
          P4: 練習
        </button>
        {/* 記録のみモード(F-13)。評価実験で「支援なし」の条件を測るための別ページ */}
        <button className={tabClass(tab === "record")} onClick={() => setTab("record")}>
          実験: 記録のみ
        </button>
      </div>
      {tab === "practice-p1" && <PracticeDebug />}
      {tab === "camera" && <CameraDebug />}
      {tab === "calibration" && (
        <CalibrationDebug
          midi={midi}
          onCalibrated={(calibration, deviceId) =>
            setCalibrationInfo({ calibration, deviceId })
          }
        />
      )}
      {tab === "practice" && (
        <PracticeScreen
          key="practice"
          calibrationInfo={calibrationInfo}
          settings={settings}
          onChangeSettings={setSettings}
          midi={midi}
          selectedSongId={selectedSongId}
          onChangeSelectedSong={setSelectedSongId}
        />
      )}
      {/* 記録のみモード(F-13)。
          ※ 通常の練習とは別のスロットに置くこと。同じスロットで recordOnly だけ
            切り替えると state(判定ログ)が残り、通常練習のログが実験データに混ざる。
            キャリブレーション・設定・MIDI は App が持つものを共有する
            (記録のみのためにキャリブレーションをやり直す必要はない) */}
      {tab === "record" && (
        <PracticeScreen
          key="record"
          recordOnly
          calibrationInfo={calibrationInfo}
          settings={settings}
          onChangeSettings={setSettings}
          midi={midi}
          selectedSongId={selectedSongId}
          onChangeSelectedSong={setSelectedSongId}
        />
      )}
    </div>
  );
}
