// S-04 練習画面(仕様書 F-05)
//
// - 進行位置(次に弾くべき音と指番号)の大きな表示(9 章: 画面を見なくても使える視認性優先)
// - 打鍵ごとのリアルタイム判定: 運指ミス=ビープ A +「指番号: 正解 X / 実際 Y」、音ミス=ビープ B、正解=無音
// - 一時停止 / 最初からやり直し / 小節番号を指定して途中から開始
// - 判定ログの記録(JSON ダウンロードは F-06 / P5)
// - カメラプレビュー + ランドマーク + 鍵盤白線オーバーレイ
// - キャリブレーション未実施なら「音判定のみモード」(F-01)として動く
//
// Note On 時のフレームはリングバッファの getNearestFrame(打鍵時刻に最も近いフレーム)を
// 使う(仕様書 7.2 の重要注記)。判定は Note On ハンドラ内で同期実行し、その場でビープを
// 鳴らすため、フィードバックまで 200ms 以内(10 章)を満たす。

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FeedbackSound } from "../audio/feedback";
import { getReferenceTone } from "../audio/referenceTone";
import { MIRROR_PREVIEW_DEFAULT } from "../core/constants";
import { noteToX } from "../core/fingerEstimator";
import { PracticeJudge } from "../core/judge";
import type {
  JudgmentEntry,
  KeyboardCalibration,
  LandmarkFrame,
  PracticeSettings,
  Song,
} from "../core/types";
import type { NoteMessage } from "../midi/types";
import { noteName, VirtualMidiKeyboard } from "../midi/virtualKeyboard";
import { getAllSongs } from "../songs";
import { getSongMusicXml } from "../songs/musicXmlStore";
import { isUserSong } from "../songs/userSongs";
import {
  drawCalibrationOverlay,
  drawLandmarks,
  type NoteOnMark,
} from "./drawLandmarks";
import { CollapsibleSection } from "./CollapsibleSection";
import { collectLastFingerMisses, visibleHands } from "./fingerMiss";
import { feedbackToPlay } from "./feedbackGate";
import { FingerMissView } from "./FingerMissView";
import { MidiDeviceSelector } from "./MidiDeviceSelector";
import { isRealKeyboardConnected, midiStatusText } from "./useMidiDevices";
import { ResultScreen } from "./ResultScreen";
import { toScorePosition } from "./scoreCursor";
import { ScoreView } from "./ScoreView";
import { scoreZoom } from "./scoreZoom";
import { resolveSelectedSong } from "./songSelection";
import { SongImport } from "./SongImport";
import { SettingsModal } from "./SettingsModal";
import { useHandCamera } from "./useHandCamera";
import type { UseMidiDevices } from "./useMidiDevices";
import { VirtualKeyboard } from "./VirtualKeyboard";

/** キャリブレーション結果と、それを取ったカメラ(App が保持し P3 → P4 へ受け渡す) */
export interface CalibrationInfo {
  calibration: KeyboardCalibration;
  deviceId: string;
}

/** 指先ランドマークの index(指番号 1〜5 に対応) */
const FINGERTIP_INDICES = [4, 8, 12, 16, 20] as const;

interface Props {
  calibrationInfo: CalibrationInfo | null;
  /** 練習の設定(F-07)。App が保持する */
  settings: PracticeSettings;
  onChangeSettings: (next: PracticeSettings) => void;
  /** MIDI デバイスの選択状態(F-01)。App が保持する */
  midi: UseMidiDevices;
  /**
   * 記録のみモード(仕様書 F-13)。評価実験で「支援なし」の条件を測るために、
   * 判定とログの記録は通常どおり行いながら、フィードバック(音・判定表示・指の図・集計)を
   * 一切出さない。既定 false = 通常の練習。
   */
  recordOnly?: boolean;
  /**
   * 選んでいる曲の ID(F-13)。App が保持してタブ間で共有する。
   * 実験中に練習タブと記録のみタブを行き来するため、切り替えで曲が戻ると
   * 違う曲を弾かせる事故になる。※ 判定ログは共有しない(タブごとに別セッション)
   */
  selectedSongId: string | null;
  onChangeSelectedSong: (id: string) => void;
}

export function PracticeScreen({
  calibrationInfo,
  settings,
  onChangeSettings,
  midi,
  recordOnly = false,
  selectedSongId,
  onChangeSelectedSong,
}: Props) {
  if (calibrationInfo) {
    return (
      <PracticeWithCamera
        info={calibrationInfo}
        settings={settings}
        onChangeSettings={onChangeSettings}
        midi={midi}
        recordOnly={recordOnly}
        selectedSongId={selectedSongId}
        onChangeSelectedSong={onChangeSelectedSong}
      />
    );
  }
  // カメラなし(音判定のみ)モード: F-01
  return (
    <PracticeCore
      calibration={null}
      getFrame={() => null}
      onMark={() => {}}
      settings={settings}
      onChangeSettings={onChangeSettings}
      midi={midi}
      recordOnly={recordOnly}
      selectedSongId={selectedSongId}
      onChangeSelectedSong={onChangeSelectedSong}
      cameraArea={
        <div style={{ background: "#3e3a26", padding: 12, borderRadius: 8, marginBottom: 12 }}>
          <strong style={{ color: "#ffd54f" }}>音判定のみモードで練習中</strong>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#ccc" }}>
            キャリブレーションが未実施のため、運指(指遣い)の判定は行いません。
            「P3: キャリブレーション・指特定」タブでキャリブレーションを完了すると、運指判定が有効になります。
          </p>
        </div>
      }
    />
  );
}

/** カメラあり(運指判定つき)の練習。キャリブレーション時と同じカメラを使う */
function PracticeWithCamera({
  info,
  settings,
  onChangeSettings,
  midi,
  recordOnly,
  selectedSongId,
  onChangeSelectedSong,
}: {
  info: CalibrationInfo;
  settings: PracticeSettings;
  onChangeSettings: (next: PracticeSettings) => void;
  midi: UseMidiDevices;
  recordOnly: boolean;
  selectedSongId: string | null;
  onChangeSelectedSong: (id: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markRef = useRef<NoteOnMark | null>(null);

  // ミラー(左右反転)表示。CSS で表示だけ反転し、座標系には反転を持ち込まない(F-01)。
  // 表示のみの変更なのでキャリブレーション・判定には影響しない
  const [mirror, setMirror] = useState(MIRROR_PREVIEW_DEFAULT);
  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;

  const onFrame = useCallback(
    (frame: LandmarkFrame, video: HTMLVideoElement) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawLandmarks(canvas, video, frame);
      drawCalibrationOverlay(
        canvas,
        info.calibration,
        markRef.current,
        mirrorRef.current,
      );
    },
    [info.calibration],
  );

  const { videoRef, trackerRef, state, errorMessage, startCamera, fps } =
    useHandCamera(onFrame, info.deviceId);

  const getFrame = useCallback(
    // Note On の時刻に最も近いフレームをリングバッファから取る(仕様書 7.2)
    (timestampMs: number) =>
      trackerRef.current?.history.getNearestFrame(timestampMs) ?? null,
    [trackerRef],
  );

  const cameraArea = (
    <div style={{ marginBottom: 12 }}>
      {state === "error" && (
        <div style={{ background: "#4e2a2a", padding: 12, borderRadius: 8, marginBottom: 8 }}>
          <p style={{ margin: 0, color: "#ff8a80" }}>
            {errorMessage}
            <br />
            カメラが使えない間は<strong>音判定のみ</strong>で練習できます。カメラ環境が変わった場合は
            「P3: キャリブレーション・指特定」タブで<strong>再キャリブレーション</strong>してください(F-03)。
          </p>
          <button onClick={() => startCamera(info.deviceId)} style={buttonStyle}>
            カメラを再試行
          </button>
        </div>
      )}
      {state === "initializing" && (
        <p style={{ color: "#ffb300" }}>カメラ初期化中…(手認識モデルの読み込みに数秒かかります)</p>
      )}
      {state === "running" && (
        <label style={{ fontSize: 14, display: "inline-block", marginBottom: 4 }}>
          <input
            type="checkbox"
            checked={mirror}
            onChange={(e) => setMirror(e.target.checked)}
          />{" "}
          左右反転(ミラー)表示
          <span style={{ fontSize: 12, color: "#777" }}>
            (表示だけ反転します。判定・キャリブレーションには影響しません)
          </span>
        </label>
      )}
      {/* 枠の大きさは .cam-frame(index.css)で決める。
          video / canvas に直接 max-height を付けると、オーバーレイが映像とずれる */}
      {/* 枠の最大幅は index.css の .practice-cam .cam-frame で決める。
          ここにインラインで書くと CSS より強く、大きい画面で広げられなくなる */}
      <div
        className="cam-frame"
        style={{ transform: mirror ? "scaleX(-1)" : "none" }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          style={{ width: "100%", display: "block", borderRadius: 8 }}
        />
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      </div>
      {/* 【F-13】記録のみモードでは打鍵マーカー(黄線・緑丸)を出さないので、説明からも外す。
          「処理速度 ◯ fps」は残す: 記録のみでは判定表示が無いため、
          カメラが動いているかを実験者が確かめる唯一の手がかりになる */}
      {state === "running" && (
        <p style={{ fontSize: 12, color: "#777", margin: "4px 0 0" }}>
          処理速度: {fps} fps | 白線=鍵盤の推定位置
          {recordOnly ? "" : " / 黄線=押した音 / 緑丸=推定に使った指先"} |
          カメラ映像は端末の外に送信されません
        </p>
      )}
    </div>
  );

  return (
    <PracticeCore
      // カメラが動いていない間は運指判定を行わない(音判定のみに降格)
      calibration={state === "running" ? info.calibration : null}
      getFrame={getFrame}
      onMark={(m) => {
        markRef.current = m;
      }}
      settings={settings}
      onChangeSettings={onChangeSettings}
      midi={midi}
      cameraArea={cameraArea}
      recordOnly={recordOnly}
      selectedSongId={selectedSongId}
      onChangeSelectedSong={onChangeSelectedSong}
    />
  );
}

// ---- 練習画面の本体(カメラの有無に依存しない部分) ----

interface CoreProps {
  /** null = 音判定のみモード(運指判定なし) */
  calibration: KeyboardCalibration | null;
  /** Note On 時刻に最も近いフレームを返す(カメラなしなら null を返す関数) */
  getFrame: (timestampMs: number) => LandmarkFrame | null;
  /** 打鍵マーカーの通知(カメラプレビューのオーバーレイ用) */
  onMark: (mark: NoteOnMark | null) => void;
  /** 練習の設定(F-07) */
  settings: PracticeSettings;
  onChangeSettings: (next: PracticeSettings) => void;
  /** MIDI デバイスの選択状態(F-01) */
  midi: UseMidiDevices;
  /** カメラプレビュー or モード表示のバナー */
  cameraArea: ReactNode;
  /** 記録のみモード(F-13)。フィードバックを一切出さない */
  recordOnly?: boolean;
  /** 選んでいる曲の ID(F-13。App が保持してタブ間で共有する) */
  selectedSongId: string | null;
  onChangeSelectedSong: (id: string) => void;
}

function PracticeCore({
  calibration,
  getFrame,
  onMark,
  settings,
  onChangeSettings,
  midi,
  cameraArea,
  recordOnly = false,
  selectedSongId,
  onChangeSelectedSong,
}: CoreProps) {
  // 曲一覧は state に持つ。getAllSongs() を毎描画で呼ぶと曲オブジェクトの参照が毎回変わり、
  // 判定エンジンが作り直されて練習の進行が消えるため、追加・削除のときだけ作り直す
  const [songList, setSongList] = useState<Song[]>(() => getAllSongs());
  // 選んでいる曲は App が ID で持つ(タブを切り替えても変わらないように。F-13)。
  // ここでは一覧の中から引き直すだけ。resolveSelectedSong は一覧の要素そのものを返すので、
  // 参照が変わらず、下の「曲が変わったら判定エンジンを作り直す」判定が誤作動しない
  const song = resolveSelectedSong(songList, selectedSongId);

  // クラスインスタンスは ref に保持(再レンダリングで作り直さない)
  const keyboardRef = useRef<VirtualMidiKeyboard | null>(null);
  keyboardRef.current ??= new VirtualMidiKeyboard();
  const feedbackRef = useRef<FeedbackSound | null>(null);
  feedbackRef.current ??= new FeedbackSound();

  // 曲が変わったら判定エンジンを作り直す(現在の設定を引き継ぐ)
  const judgeRef = useRef<PracticeJudge | null>(null);
  const judgeSongRef = useRef<Song | null>(null);
  if (judgeRef.current === null || judgeSongRef.current !== song) {
    judgeRef.current = new PracticeJudge(song, {
      undeterminedAsMiss: settings.undeterminedAsMiss,
      targetHands: settings.targetHands,
    });
    judgeSongRef.current = song;
  }

  const [lastEntry, setLastEntry] = useState<JudgmentEntry | null>(null);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState("");
  const [measureInput, setMeasureInput] = useState("1");
  // 結果画面(S-05)の表示(完走で自動遷移 or 中断ボタン)
  const [showResult, setShowResult] = useState(false);
  // 設定モーダル(S-06)の表示
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 楽譜の表示(F-11)。判定には関係しない表示の設定なので、PracticeSettings には入れない
  const [showScore, setShowScore] = useState(true);

  // 楽譜の拡大率を画面の大きさから決める(F-11)。
  // 【重要】scoreZoom は段階値を返すので、ここでサイズが数 px 変わっても拡大率は変わらない。
  // 拡大率が変わると ScoreView が楽譜を読み直す(innerHTML="" → load → render)ため、
  // resize はデバウンスし、拡大率が実際に変わったときだけ再描画されるようにしている
  const [viewport, setViewport] = useState(() => ({
    w: typeof window === "undefined" ? 0 : window.innerWidth,
    h: typeof window === "undefined" ? 0 : window.innerHeight,
  }));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        setViewport({ w: window.innerWidth, h: window.innerHeight });
      }, 200);
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  // 参加者 ID(F-13)。入力欄は結果画面に描くが、state はここに持つ。
  // 結果画面は閉じると消えてしまい、2 回弾いてもらうときに打ち直しになるため。
  // 判定・ログには一切使わない(保存するファイルの名前と中身にだけ入る)
  const [participantId, setParticipantId] = useState("");
  // 楽譜の中身は曲ごとに読み込む(無い曲は null。従来の表示で練習できる)
  const musicXml = useMemo(
    () => (showScore ? getSongMusicXml(song.id) : null),
    [showScore, song.id],
  );
  // 判定エンジンの内部状態変更を画面に反映させるためのカウンタ
  const [, setVersion] = useState(0);

  // Note On ハンドラから最新の props/state を参照するための ref
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const calibrationRef = useRef(calibration);
  calibrationRef.current = calibration;
  const getFrameRef = useRef(getFrame);
  getFrameRef.current = getFrame;
  const onMarkRef = useRef(onMark);
  onMarkRef.current = onMark;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const showResultRef = useRef(showResult);
  showResultRef.current = showResult;
  const recordOnlyRef = useRef(recordOnly);
  recordOnlyRef.current = recordOnly;

  // 設定の変更を judge / feedback に即反映(セッションは切らない)
  useEffect(() => {
    judgeRef.current?.setUndeterminedAsMiss(settings.undeterminedAsMiss);
    judgeRef.current?.setTargetHands(settings.targetHands);
    // 【F-13】記録のみモードでは、設定に関わらずフィードバック音を鳴らさない
    feedbackRef.current?.setEnabled(recordOnly ? false : settings.feedbackEnabled);
    feedbackRef.current?.setVolume(settings.feedbackVolume);
  }, [settings, recordOnly]);

  // Note On → 判定 → フィードバック音。
  // バーチャル鍵盤と実 MIDI デバイスの両方を購読する(仕様書 F-02: 判定側は入力源を区別しない)。
  // 実機を選んでいてもバーチャル鍵盤は使えるままにする(実機不調時の代替・テストのため)。
  const midiInput = midi.midiInput;
  useEffect(() => {
    const referenceTone = getReferenceTone();

    const handleNoteOn = ({ note, timestampMs }: NoteMessage) => {
      // 【F-08】参照音は判定より先に、かつ下の早期 return より前に鳴らす。
      // 一時停止中でも鳴らす(一時停止は「判定を止める」機能であって楽器を黙らせる機能ではない)。
      referenceTone.noteOn(note);

      // 一時停止中・結果表示中の打鍵は判定しない(ログにも残さない)
      if (pausedRef.current || showResultRef.current) return;
      const judge = judgeRef.current!;
      // 演奏終了後の打鍵はセッションに含めない(やり直しで新セッション開始)
      if (judge.isFinished()) return;

      const calib = calibrationRef.current;
      const frame = calib ? getFrameRef.current(timestampMs) : null;
      const entry = judge.handleNoteOn(note, timestampMs, frame, calib);

      // フィードバック音(F-05)。判定は同期なので Note On から 200ms 以内(10 章)。
      // 鳴らすかどうかの判断は feedbackGate(テストあり)に任せる。
      // 【F-13】記録のみモードでは必ず "none" が返る(=音を出さない)
      const toPlay = feedbackToPlay(
        entry.feedback,
        recordOnlyRef.current,
        settingsRef.current.clickOnCorrect,
      );
      if (toPlay === "noteMiss") {
        feedbackRef.current!.noteMiss();
      } else if (toPlay === "fingerMiss") {
        feedbackRef.current!.fingerMiss();
      } else if (toPlay === "click") {
        feedbackRef.current!.click();
      }

      // 【F-13】記録のみモードでは打鍵マーカーを出さない
      // (押した鍵盤の位置と推定に使った指先が見えると、ミスの手がかりになる)
      onMarkRef.current(recordOnlyRef.current ? null : buildMark(entry, frame, calib));
      setLastEntry(entry);
      setVersion((v) => v + 1);

      // 最終イベント達成 → 自動で結果画面へ(仕様書 7.1)
      if (entry.finished) {
        setShowResult(true);
      }
    };

    // 鍵盤を離したら参照音を止める(実際のピアノのダンパーと同じ)
    const handleNoteOff = ({ note }: NoteMessage) => referenceTone.noteOff(note);

    const keyboard = keyboardRef.current!;
    const offs = [
      keyboard.addNoteOnListener(handleNoteOn),
      midiInput.addNoteOnListener(handleNoteOn),
      keyboard.addNoteOffListener(handleNoteOff),
      midiInput.addNoteOffListener(handleNoteOff),
    ];
    return () => offs.forEach((off) => off());
    // recordOnly はマウント中に変わらない(タブごとに別インスタンス)が、
    // 依存に入れておく(片方だけ入れると取り違えたときに静かに音が鳴るため)
  }, [midiInput, recordOnly]);

  // 画面離脱時に鳴っている参照音を止める。
  // ※ AudioContext はアプリ共有(F-08)なので閉じてはいけない。
  //   閉じると resume できず、以後アプリ全体が無音になる。
  useEffect(() => {
    return () => getReferenceTone().stopAll();
  }, []);

  const judge = judgeRef.current;
  const finished = judge.isFinished();
  const current = judge.getCurrentEvent();
  const counts = judge.getCounts();
  const view = lastEntry ? judgmentView(lastEntry) : null;
  // ミスした指の表示(F-12)。やり直し・小節指定開始・曲切替ではログが消えるので、色も自動で消える
  const fingerMisses = collectLastFingerMisses(judge.getLog());
  // 図に出す手(F-12)。下の帯と右の列の 2 か所に同じ値を渡すこと
  const fingerHands = visibleHands(song, settings.targetHands);
  // 直前の打鍵が運指ミスなら、文字の判定表示は省く(指の表示と同じ内容になるため)
  const isFingerMiss = lastEntry?.fingering.kind === "miss";

  /** 曲を切り替えるときの共通リセット(曲の追加・削除でも同じ状態に戻す)
      ※ ID を変えるだけでは足りない。一時停止・直前の判定表示・打鍵マーカーが
         前の曲のまま残ってしまうため、ここのリセットは必ず通すこと */
  const switchSong = (next: Song) => {
    onChangeSelectedSong(next.id);
    setLastEntry(null);
    setMessage("");
    setPaused(false);
    setShowResult(false);
    onMark(null);
  };

  /** 曲を追加したとき: 一覧を作り直し、その曲を選択する */
  const handleSongAdded = (added: Song) => {
    const next = getAllSongs();
    setSongList(next);
    switchSong(next.find((s) => s.id === added.id) ?? added);
  };

  /**
   * 曲を削除したとき: 一覧を作り直す。
   * 選択中の曲を消した場合は先頭の曲に移す
   * (そうしないと選択欄が空になり、削除済みの曲で判定が動き続ける)
   */
  const handleSongRemoved = (removedId: string) => {
    const next = getAllSongs();
    setSongList(next);
    if (song.id === removedId) {
      switchSong(next[0]);
    }
  };

  const restart = () => {
    judge.restart();
    setLastEntry(null);
    setMessage("");
    setPaused(false);
    setShowResult(false);
    onMark(null);
    setVersion((v) => v + 1);
  };

  const startFromMeasure = () => {
    const measure = Number(measureInput);
    if (!Number.isInteger(measure) || !judge.startFromMeasure(measure)) {
      setMessage(`小節 ${measureInput} はこの曲にありません`);
      return;
    }
    setLastEntry(null);
    setMessage(`${measure} 小節目から開始します`);
    setPaused(false);
    onMark(null);
    setVersion((v) => v + 1);
  };

  return (
    // practice-screen: 画面の高さを使い切るための足場(index.css の新クエリ)
    // with-score: 楽譜を出しているときはカメラと文字を小さくする(index.css)
    <div className={"practice-screen" + (musicXml ? " with-score" : "")}>
      {/* ヘッダ(1 行): 畳んでいても分かるように曲名と MIDI の状態を出す(仕様書 9 章) */}
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 6,
        }}
      >
        {/* 「練習」はタブに出ているので、ヘッダは曲名から始める(横持ちで 1 行に収めるため) */}
        <strong style={{ fontSize: 16 }}>{song.title}</strong>
        {/* 【F-13】実験者が条件を取り違えないよう、このモードであることを明示する。
            ヘッダは 1 行に収める前提なので、これ以上要素を増やさない(9 章) */}
        {recordOnly && (
          <span
            style={{
              fontSize: 12,
              background: "#4a3b6b",
              color: "#d1c4e9",
              border: "1px solid #7e57c2",
              borderRadius: 4,
              padding: "2px 6px",
            }}
          >
            記録のみ(フィードバックなし)
          </span>
        )}
        {/* 楽譜を出す設定なのに楽譜データが無い曲のとき(F-11。場所を取らないよう 1 行で) */}
        {showScore && !musicXml && (
          <span style={{ fontSize: 12, color: "#999" }}>楽譜なし</span>
        )}
        <span style={{ fontSize: 13, color: "#8bc34a" }}>{midiStatusText(midi)}</span>
        <button onClick={() => setShowScore((v) => !v)} style={buttonStyle}>
          {showScore ? "楽譜を隠す" : "楽譜を出す"}
        </button>
        <button onClick={() => setSettingsOpen(true)} style={buttonStyle}>
          ⚙ 設定
        </button>
      </div>

      {/* 楽譜を出すときは、横画面では楽譜(左)とカメラ・練習情報(右)を左右に並べる。
          縦に積むと画面の高さが足りなくなるため(仕様書 9 章・F-11) */}
      <div className="practice-main">
      {/* 楽譜(F-11)。楽譜データが無い曲では案内だけ出して、従来の表示で練習できるようにする */}
      {showScore && musicXml && (
        <div className="practice-score">
          <ScoreView
            musicXml={musicXml}
            position={toScorePosition(finished ? null : current)}
            zoom={scoreZoom(viewport.w, viewport.h)}
          />
        </div>
      )}

      {/* 横画面ではカメラ(左)と情報(右)を左右に並べる。縦画面では従来どおり縦積み */}
      <div className="practice-top">
        <div className="practice-cam">{cameraArea}</div>
        {/* ミスした指の表示(F-12)の置き場所【大きい画面用】。
            大きい画面ではここが「楽譜の下の帯」の真ん中になり、カメラと「次に弾く音」の間に入る。
            楽譜から視線を真下に落とすだけで図に届くようにするため(仕様書 F-12 / 9 章)。
            小さい画面では display: none にして、下の .finger-slot-info のほうを出す
            (横に並べる幅が無く、ここに出すと帯のぶん高さが増えて
             960x600 の「スクロールなし」が壊れるため)。
            【重要】CSS の display で切り替えること。条件レンダリングにすると、
            画面の大きさが変わるたびにマウントし直しになる */}
        {/* 【F-13】記録のみモードでは出さない */}
        {calibration && !recordOnly && (
          <div className="finger-slot finger-slot-bottom">
            <FingerMissView handMisses={fingerMisses ?? []} hands={fingerHands} />
          </div>
        )}
        <div className="practice-info">

      {/* 進行位置(遠目でも分かる大きな表示) */}
      <div style={{ margin: "8px 0" }}>
        {finished ? (
          <div style={{ fontSize: 40, fontWeight: "bold", color: "#42a5f5" }}>
            演奏終了 🎉
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 14, color: "#aaa" }}>
              次に弾く音({judge.getCursor() + 1} / {song.events.length}
              {paused ? "・一時停止中" : ""})
            </div>
            {/* 遠目でも読めるよう大きく(大きさは index.css の .next-note。
                楽譜を出しているときは場所を譲って少し小さくする) */}
            <div
              className="next-note"
              style={{ fontWeight: "bold", opacity: paused ? 0.4 : 1 }}
            >
              {current.notes.map((n) => (
                <span key={`${n.midi}-${n.hand}`} style={{ marginRight: 24 }}>
                  {noteName(n.midi)}
                  <span className="next-note-sub" style={{ color: "#80cbc4" }}>
                    (指{n.finger ?? "-"} / {n.hand === "R" ? "右" : "左"})
                  </span>
                </span>
              ))}
            </div>
            <div style={{ fontSize: 12, color: "#777" }}>
              {current.measure} 小節目の {current.posInMeasure} 番目
            </div>
          </div>
        )}
      </div>

      {/* 直前の判定結果。【F-13】記録のみモードでは出さない */}
      {!recordOnly && (
        <div
          className="judgment-text"
          style={{ fontWeight: "bold", color: view?.color ?? "#666" }}
        >
          {/* 運指ミスのときは、同じ内容を下の指の表示(F-12)が出すので文字は省く */}
          {isFingerMiss ? "" : (view?.text ?? "鍵盤を押すと判定が始まります")}
        </div>
      )}

      {/* ミスした指の表示(F-12)の置き場所【小さい画面用】。
          大きい画面では下の .finger-slot-bottom のほうを出す(index.css で切り替え)。
          【重要】CSS の display で切り替えること。条件レンダリングにすると、
          画面の大きさが変わるたびにマウントし直しになる */}
      {calibration && !recordOnly && (
        <div className="finger-slot finger-slot-info">
          <FingerMissView handMisses={fingerMisses ?? []} hands={fingerHands} />
        </div>
      )}

      {/* 集計(F-06 の速報値)。ヘッダが 2 行になるのを避けるため、練習情報の列に置く。
          【F-13】記録のみモードでは出さない */}
      {!recordOnly && (
        <div style={{ fontSize: 13, color: "#aaa" }}>
          打鍵 {counts.totalNoteOns} / 音ミス {counts.noteMisses} / 運指ミス {counts.fingerMisses} /
          判定不能 {counts.undetermined}
        </div>
      )}
        </div>
      </div>
      </div>


      {/* 操作(F-05: 一時停止 / やり直し / 小節指定開始)+ 結果・設定 */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <button onClick={() => setPaused((p) => !p)} style={buttonStyle} disabled={finished}>
          {paused ? "再開" : "一時停止"}
        </button>
        <button onClick={restart} style={buttonStyle}>
          やり直す
        </button>
        <label style={{ fontSize: 14 }}>
          <input
            type="number"
            min={1}
            value={measureInput}
            onChange={(e) => setMeasureInput(e.target.value)}
            style={{ width: 60, fontSize: 14, padding: 4 }}
          />{" "}
          小節目から
        </label>
        <button onClick={startFromMeasure} style={buttonStyle}>
          開始
        </button>
        <button onClick={() => setShowResult(true)} style={buttonStyle}>
          {recordOnly ? "記録を保存" : "結果を見る"}
        </button>
        {/* 【F-13】タブを移るとログが消えるので、保存を促す(短く書く。長いと横持ちで折り返す) */}
        {recordOnly && (
          <span style={{ color: "#999", fontSize: 12 }}>保存はこのページで(移動すると消えます)</span>
        )}
        {message && <span style={{ color: "#ffb300", fontSize: 14 }}>{message}</span>}
      </div>

      {/* 練習中に操作しないものは折りたたむ(仕様書 9 章)。
          中身は閉じていても DOM に残るので、機能は今までどおり使える */}
      <CollapsibleSection title="準備" summary={`曲・楽譜の追加・MIDI 機器(${song.title})`}>
        {/* 曲選択(正式な楽曲選択画面 S-03 は P5) */}
        <label style={{ fontSize: 14, display: "inline-block", margin: "8px 0" }}>
          曲:{" "}
          <select
            value={song.id}
            onChange={(e) => {
              const next = songList.find((s) => s.id === e.target.value);
              if (next) switchSong(next);
            }}
            style={{ fontSize: 14, padding: 4 }}
          >
            {songList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>

        {/* 楽譜ファイルの追加(F-09) */}
        <div style={{ marginBottom: 8 }}>
          <SongImport
            allSongs={songList}
            selectedSong={song}
            selectedIsUserSong={isUserSong(song)}
            onAdded={handleSongAdded}
            onRemoved={handleSongRemoved}
          />
        </div>

        {/* MIDI 機器の選択(F-01)・Bluetooth 接続(F-10) */}
        <MidiDeviceSelector midi={midi} />
      </CollapsibleSection>

      {/* バーチャル MIDI(実キーボードが無い間の入力手段。仕様書 F-02)
          ※ 条件レンダリングにしない: 閉じている間も PC キー入力を受け続ける必要がある */}
      <CollapsibleSection
        title="バーチャル鍵盤"
        summary="画面の鍵盤 / PC のキーボードで弾けます"
        defaultOpen={!isRealKeyboardConnected(midi)}
      >
        <VirtualKeyboard keyboard={keyboardRef.current} />
      </CollapsibleSection>

      {/* 判定ログ(直近分。全ログはメモリに保持し、結果画面から JSON で保存できる)。
          【F-13】記録のみモードでは出さない(ミスが読み取れてしまうため) */}
      {!recordOnly && judge.getLog().length > 0 && (
        <CollapsibleSection
          title="判定ログ"
          summary={`直近 ${Math.min(8, judge.getLog().length)} 件 / 全 ${judge.getLog().length} 件`}
        >
          <ul style={{ paddingLeft: 20, margin: "4px 0", fontSize: 13, color: "#aaa" }}>
            {judge
              .getLog()
              .slice(-8)
              .reverse()
              .map((e, i) => (
                <li key={i} style={{ color: judgmentView(e).color }}>
                  [{e.measure}小節-{e.posInMeasure}] {noteName(e.playedMidi)}: {judgmentView(e).text}
                </li>
              ))}
          </ul>
        </CollapsibleSection>
      )}

      {/* 結果サマリー S-05(オーバーレイ表示。judge・カメラは生きたまま) */}
      {showResult && (
        <ResultScreen
          song={song}
          counts={counts}
          log={judge.getLog()}
          settings={settings}
          finished={finished}
          onRetry={restart}
          onClose={() => setShowResult(false)}
          recordOnly={recordOnly}
          participantId={participantId}
          onChangeParticipantId={setParticipantId}
        />
      )}

      {/* 設定モーダル S-06 */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={onChangeSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

/** 打鍵マーカー(カメラオーバーレイ用): 押した音の位置と、推定に使われた指先 */
function buildMark(
  entry: JudgmentEntry,
  frame: LandmarkFrame | null,
  calibration: KeyboardCalibration | null,
): NoteOnMark | null {
  if (!calibration) return null;
  const kx = noteToX(calibration, entry.playedMidi);
  let tipX: number | null = null;
  let tipY: number | null = null;

  const f = entry.fingering;
  const s = entry.soundResult;
  if (
    (f.kind === "ok" || f.kind === "miss") &&
    frame &&
    (s.type === "correct" || s.type === "finished")
  ) {
    const target = frame.hands
      .filter((h) => h.handedness === s.note.hand)
      .sort((a, b) => b.score - a.score)[0];
    const tip = target?.landmarks[FINGERTIP_INDICES[f.estimated.finger - 1]];
    if (tip) {
      tipX = tip.x;
      tipY = tip.y;
    }
  }
  return { kx, tipX, tipY };
}

/** 判定結果の表示文言と色(F-05) */
function judgmentView(entry: JudgmentEntry): { text: string; color: string } {
  const s = entry.soundResult;
  switch (s.type) {
    case "wrongNote":
      return { text: `音ミス(${noteName(entry.playedMidi)} を押しました)`, color: "#ef5350" };
    case "skipJump":
      return {
        text: `弾き飛ばしを検出 → ${s.skippedEventIndices.length} 音スキップして先へ(音ミス扱い)`,
        color: "#ffb300",
      };
    case "duplicateIgnored":
      return { text: "(無視: 達成済みの音)", color: "#9e9e9e" };
    case "correct":
    case "finished": {
      if (s.type === "finished" && s.skippedEventIndices) {
        return { text: "弾き飛ばしで最後まで到達(音ミス扱い)", color: "#ffb300" };
      }
      const f = entry.fingering;
      switch (f.kind) {
        case "ok":
          return { text: `正解(指 ${f.estimated.finger})`, color: "#4caf50" };
        case "miss":
          // F-05 指定の表示形式
          return {
            text: `運指ミス 指番号: 正解 ${f.expectedFinger} / 実際 ${f.estimated.finger}`,
            color: "#ff7043",
          };
        case "undetermined":
          return f.treatedAsMiss
            ? { text: "指の判定不能(ミス扱い)", color: "#ff7043" }
            : { text: "音は正解(指は判定不能のため記録のみ)", color: "#9ccc65" };
        case "skipped":
          return f.reason === "noFinger"
            ? { text: "正解(この音は譜面に指番号なし)", color: "#4caf50" }
            : { text: "正解(音のみ判定)", color: "#4caf50" };
        case "notApplicable":
          return { text: "正解", color: "#4caf50" };
      }
    }
  }
}

const buttonStyle: React.CSSProperties = {
  padding: "6px 16px",
  fontSize: 14,
  background: "#3b3b52",
  color: "#eee",
  border: "1px solid #666",
  borderRadius: 6,
  cursor: "pointer",
};
