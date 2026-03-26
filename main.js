import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Shield, Megaphone, Clock, Zap, RotateCcw, Home, Skull, Trophy, Timer, Move, Star, TrendingUp, FastForward } from 'lucide-react';

// --- 定数・カラー設定 ---
const COLORS = {
  road: '#2D3436',
  sidewalk: '#636E72',
  crossing: '#DFE6E9',
  player: '#F1C40F',
  pedestrian: '#3498DB',
  retreating: '#A29BFE',
  car: '#E74C3C',
  lightGreen: '#2ECC71',
  lightRed: '#E74C3C',
};

const STOP_LINE = 90; 
const INITIAL_CARS = [
  { id: 1, x: 280, y: -100, speed: 2.8, type: 'V', stopped: false, mustClear: false },
  { id: 2, x: 280, y: -400, speed: 3.5, type: 'V', stopped: false, mustClear: false },
  { id: 3, x: -100, y: 280, speed: 3.15, type: 'H', stopped: false, mustClear: false },
  { id: 4, x: -500, y: 280, speed: 2.45, type: 'H', stopped: false, mustClear: false },
];

const App = () => {
  // --- ゲーム状態 ---
  const [time, setTime] = useState(0); 
  const [gameState, setGameState] = useState('playing'); 
  const [pedestrianSignal, setPedestrianSignal] = useState(true);
  const [isBlinking, setIsBlinking] = useState(false);
  const [isLevelingUp, setIsLevelingUp] = useState(false); 
  const [resumeCountdown, setResumeCountdown] = useState(0); 
  const [finalScore, setFinalScore] = useState(null);
  const [level, setLevel] = useState(1);

  const [playerPos, setPlayerPos] = useState({ x: 75, y: 75 });
  const playerPosRef = useRef({ x: 75, y: 75 });
  const keysPressed = useRef({});
  
  const canvasRef = useRef(null);
  const graphCanvasRef = useRef(null); 
  const requestRef = useRef();
  
  const pedsRef = useRef([]);
  const carsRef = useRef(JSON.parse(JSON.stringify(INITIAL_CARS)));

  const signalTimerRef = useRef(0);
  const SIGNAL_CYCLE = 10000; 
  const BLINK_START = 7000;  

  // --- 発生頻度・速度計算ロジック (ガウス関数) ---
  const getTrafficMetrics = (mins) => {
    const peak1 = 720;  // 12:00
    const peak2 = 1140; // 19:00
    const sigma = 120;  
    const spawnBase = 0.7;   // 最小発生頻度を0.7に変更

    // ガウス関数による強度の計算 (0.0 - 1.0)
    const g1 = Math.exp(-Math.pow(mins - peak1, 2) / (2 * Math.pow(sigma, 2)));
    const g2 = Math.exp(-Math.pow(mins - peak2, 2) / (2 * Math.pow(sigma, 2)));
    const intensity = Math.max(g1, g2);
    
    return {
      spawnMultiplier: spawnBase + (1.0 - spawnBase) * intensity, // 0.7 - 1.0
      speedMultiplier: 1.0 + intensity * 0.3,                    // 1.0 - 1.3
      intensity: intensity
    };
  };

  const metrics = useMemo(() => getTrafficMetrics(time % 1440), [time]);

  // --- スキルオプション ---
  const skillOptions = [
    { id: 1, name: '広域メガホン', desc: '押し戻しの判定範囲が20%拡大', icon: <Megaphone className="w-8 h-8 text-blue-400" /> },
    { id: 2, name: '緊急ダッシュ', desc: 'プレイヤーの移動速度が上昇', icon: <Zap className="w-8 h-8 text-yellow-400" /> },
    { id: 3, name: 'バリケード強化', desc: '信号待ちの歩行者の挙動を安定化', icon: <Shield className="w-8 h-8 text-purple-400" /> },
  ];

  useEffect(() => {
    if (resumeCountdown > 0) {
      const timer = setTimeout(() => setResumeCountdown(resumeCountdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resumeCountdown]);

  const spawnPedestrian = () => {
    const isHorizontal = Math.random() > 0.5;
    const side = Math.random() > 0.5 ? 'start' : 'end';
    // ベース速度に時間帯による速度倍率を適用
    const baseSpeed = (0.6 + Math.random() * 0.4) * 0.2592 * metrics.speedMultiplier;

    let ped = {
      id: Math.random(),
      type: isHorizontal ? 'H' : 'V',
      speed: baseSpeed,
      stopOffset: Math.random() * 20 - 10, 
      wiggle: Math.random() * Math.PI * 2,
      state: 'normal',
    };

    if (isHorizontal) {
      ped.x = side === 'start' ? -30 : 630;
      ped.y = Math.random() > 0.5 ? 200 : 400;
      ped.homeX = ped.x; ped.homeY = ped.y;
      ped.targetX = side === 'start' ? 650 : -50;
      ped.targetY = ped.y;
    } else {
      ped.x = Math.random() > 0.5 ? 200 : 400;
      ped.y = side === 'start' ? -30 : 630;
      ped.homeX = ped.x; ped.homeY = ped.y;
      ped.targetX = ped.x;
      ped.targetY = side === 'start' ? 650 : -50;
    }
    return ped;
  };

  useEffect(() => {
    if (gameState !== 'playing' || isLevelingUp) return;
    
    const timeInterval = setInterval(() => {
      if (resumeCountdown === 0) {
        setTime(prev => {
          const next = (prev + 1) % 1440; 
          if (next > 0 && next % 30 === 0) setIsLevelingUp(true);
          return next;
        });
      }
    }, 1000);

    const logicInterval = setInterval(() => {
      if (resumeCountdown > 0) return;

      signalTimerRef.current += 100;
      const currentTime = signalTimerRef.current % (SIGNAL_CYCLE * 2);
      
      if (currentTime < SIGNAL_CYCLE) {
        if (!pedestrianSignal) {
          setPedestrianSignal(true);
          pedsRef.current.forEach(p => { p.state = 'normal'; });
          carsRef.current.forEach(car => {
            const pos = car.type === 'V' ? car.y : car.x;
            if (pos > STOP_LINE - 10) car.mustClear = true;
            else car.mustClear = false;
          });
        }

        const blinkTime = currentTime - BLINK_START;
        if (blinkTime >= 0) {
          setIsBlinking(true);
          const decay = Math.exp(-0.0025 * blinkTime);
          if (Math.random() < 0.18 * metrics.spawnMultiplier * decay) pedsRef.current.push(spawnPedestrian());
        } else {
          setIsBlinking(false);
          if (Math.random() < 0.18 * metrics.spawnMultiplier) pedsRef.current.push(spawnPedestrian());
        }
      } else {
        if (pedestrianSignal) {
          setPedestrianSignal(false);
          setIsBlinking(false);
          carsRef.current.forEach(car => { car.mustClear = false; car.stopped = false; });
        }
      }
    }, 100);

    return () => {
      clearInterval(timeInterval);
      clearInterval(logicInterval);
    };
  }, [gameState, pedestrianSignal, isLevelingUp, resumeCountdown, metrics]);

  useEffect(() => {
    const handleKeyDown = (e) => keysPressed.current[e.key] = true;
    const handleKeyUp = (e) => keysPressed.current[e.key] = false;
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // --- グラフの描画 ---
  useEffect(() => {
    const gCanvas = graphCanvasRef.current;
    if (!gCanvas) return;
    const gCtx = gCanvas.getContext('2d');
    const gw = gCanvas.width;
    const gh = gCanvas.height;

    const drawGraph = () => {
      gCtx.clearRect(0, 0, gw, gh);
      gCtx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      gCtx.fillRect(0, 0, gw, gh);

      // ガイドライン (0.7倍と1.0倍)
      gCtx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      gCtx.setLineDash([2, 2]);
      const y07 = gh - (0.7 * gh * 0.8 + 5);
      const y10 = gh - (1.0 * gh * 0.8 + 5);
      gCtx.beginPath(); gCtx.moveTo(0, y07); gCtx.lineTo(gw, y07); gCtx.stroke();
      gCtx.beginPath(); gCtx.moveTo(0, y10); gCtx.lineTo(gw, y10); gCtx.stroke();
      gCtx.setLineDash([]);

      // 曲線
      gCtx.strokeStyle = metrics.intensity > 0.8 ? '#FF7675' : COLORS.lightGreen;
      gCtx.lineWidth = 2;
      gCtx.beginPath();
      for (let x = 0; x < gw; x++) {
        const t = (x / gw) * 1440;
        const m = getTrafficMetrics(t).spawnMultiplier;
        const y = gh - (m * gh * 0.8 + 5);
        if (x === 0) gCtx.moveTo(x, y);
        else gCtx.lineTo(x, y);
      }
      gCtx.stroke();

      // 現在時刻
      const currentX = ((time % 1440) / 1440) * gw;
      gCtx.strokeStyle = '#FFFFFF';
      gCtx.lineWidth = 2;
      gCtx.beginPath(); gCtx.moveTo(currentX, 0); gCtx.lineTo(currentX, gh); gCtx.stroke();

      gCtx.fillStyle = '#FFFFFF';
      gCtx.font = '7px sans-serif';
      gCtx.fillText('1.0x', 2, y10 - 2);
      gCtx.fillText('0.7x', 2, y07 - 2);
    };
    drawGraph();
  }, [time, metrics.intensity]);

  const animate = () => {
    if (gameState !== 'playing' || isLevelingUp) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    // 0. プレイヤー移動
    const moveSpeed = 5.95; 
    let dxM = 0; let dyM = 0;
    if (keysPressed.current['w'] || keysPressed.current['ArrowUp']) dyM -= moveSpeed;
    if (keysPressed.current['s'] || keysPressed.current['ArrowDown']) dyM += moveSpeed;
    if (keysPressed.current['a'] || keysPressed.current['ArrowLeft']) dxM -= moveSpeed;
    if (keysPressed.current['d'] || keysPressed.current['ArrowRight']) dxM += moveSpeed;

    if (dxM !== 0 && dyM !== 0) {
      const diag = 1 / Math.sqrt(2);
      dxM *= diag; dyM *= diag;
    }
    playerPosRef.current.x = Math.max(15, Math.min(w - 15, playerPosRef.current.x + dxM));
    playerPosRef.current.y = Math.max(15, Math.min(h - 15, playerPosRef.current.y + dyM));
    setPlayerPos({ ...playerPosRef.current });

    // 1. 環境
    ctx.fillStyle = COLORS.sidewalk; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = COLORS.road;
    ctx.fillRect(150, 0, 300, h);
    ctx.fillRect(0, 150, w, 300);

    // 2. 横断歩道
    const blinkVisible = isBlinking ? (Math.floor(Date.now() / 250) % 2 === 0) : true;
    ctx.strokeStyle = COLORS.crossing;
    ctx.setLineDash([12, 10]); ctx.lineWidth = 40;
    ctx.globalAlpha = pedestrianSignal ? (blinkVisible ? 1.0 : 0.3) : 0.1;
    ctx.beginPath(); ctx.moveTo(160, 200); ctx.lineTo(440, 200); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(160, 400); ctx.lineTo(440, 400); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(200, 160); ctx.lineTo(200, 440); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(400, 160); ctx.lineTo(400, 440); ctx.stroke();
    ctx.globalAlpha = 1.0; ctx.setLineDash([]);

    // 3. 車両ロジック
    carsRef.current.forEach(car => {
      const carW = car.type === 'V' ? 40 : 70;
      const carH = car.type === 'V' ? 70 : 40;
      const pos = car.type === 'V' ? car.y : car.x;
      let currentVelocity = car.speed;
      let shouldStop = false;

      if (resumeCountdown > 0) {
        shouldStop = true;
      } else {
        const carAhead = carsRef.current.find(other => 
          other.id !== car.id && other.type === car.type &&
          (car.type === 'V' ? (other.y > car.y && other.y < car.y + 110) : (other.x > car.x && other.x < car.x + 110))
        );

        if (pedestrianSignal && !car.mustClear) {
          if (pos < STOP_LINE) {
            if (pos + car.speed >= STOP_LINE) {
              if (car.type === 'V') car.y = STOP_LINE; else car.x = STOP_LINE;
              shouldStop = true;
            }
          } else {
            shouldStop = car.stopped;
          }
        }
        if (carAhead && carAhead.stopped) shouldStop = true;
      }

      if (shouldStop) { car.stopped = true; currentVelocity = 0; }
      else { 
        car.stopped = false; 
        const collisionNear = pedsRef.current.some(p => Math.abs(p.x - (car.x + carW/2)) < 50 && Math.abs(p.y - (car.y + carH/2)) < 50);
        if (collisionNear) currentVelocity *= 0.3;
      }

      if (car.type === 'V') car.y += currentVelocity; else car.x += currentVelocity;
      const isOffScreen = (car.type === 'V' && car.y > 650) || (car.type === 'H' && car.x > 650);
      if (isOffScreen) {
        car.mustClear = false; car.stopped = false;
        if (car.type === 'V') { car.y = -180; car.speed = (4 + Math.random() * 2) * 0.42; }
        else { car.x = -180; car.speed = (4 + Math.random() * 2) * 0.42; }
      }

      ctx.fillStyle = COLORS.car;
      if (car.type === 'V') {
        ctx.fillRect(car.x, car.y, 40, 70);
        if (car.stopped) { ctx.fillStyle = '#FF0000'; ctx.fillRect(car.x+5, car.y, 10, 5); ctx.fillRect(car.x+25, car.y, 10, 5); }
      } else {
        ctx.fillRect(car.x, car.y, 70, 40);
        if (car.stopped) { ctx.fillStyle = '#FF0000'; ctx.fillRect(car.x, car.y+5, 5, 10); ctx.fillRect(car.x, car.y+25, 5, 10); }
      }
    });

    // 4. 歩行者ロジック
    pedsRef.current = pedsRef.current.filter(p => {
      const dxP = p.x - playerPosRef.current.x;
      const dyP = p.y - playerPosRef.current.y;
      const distP = Math.sqrt(dxP * dxP + dyP * dyP);
      if (distP < 48) {
        const pushForce = 4.0;
        p.x += (dxP / distP) * pushForce; p.y += (dyP / distP) * pushForce;
        if (!pedestrianSignal || isBlinking) p.state = 'retreating';
      }

      const tx = p.state === 'retreating' ? p.homeX : p.targetX;
      const ty = p.state === 'retreating' ? p.homeY : p.targetY;
      const dx = tx - p.x; const dy = ty - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 5 && p.state === 'normal') return false; 

      let canMove = true;
      if (!pedestrianSignal && p.state === 'normal') {
        const stopMin = 145 + p.stopOffset; const stopMax = 455 - p.stopOffset;
        if (p.type === 'H') {
          if (p.targetX > p.x && p.x < 150 && p.x + p.speed > stopMin) canMove = false;
          if (p.targetX < p.x && p.x > 450 && p.x - p.speed < stopMax) canMove = false;
        } else {
          if (p.targetY > p.y && p.y < 150 && p.y + p.speed > stopMin) canMove = false;
          if (p.targetY < p.y && p.y > 450 && p.y - p.speed < stopMax) canMove = false;
        }
      }

      if (canMove && dist > 2) { p.x += (dx / dist) * p.speed; p.y += (dy / dist) * p.speed; }
      else if (!canMove) { p.wiggle += 0.1; p.x += Math.cos(p.wiggle) * 0.2; p.y += Math.sin(p.wiggle) * 0.2; }

      carsRef.current.forEach(car => {
        const carW = car.type === 'V' ? 40 : 70; const carH = car.type === 'V' ? 70 : 40;
        if (p.x > car.x && p.x < car.x + carW && p.y > car.y && p.y < car.y + carH) { setGameState('gameover'); setFinalScore(time); }
      });

      ctx.fillStyle = p.state === 'retreating' ? COLORS.retreating : COLORS.pedestrian;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fill();
      return true;
    });

    // 5. プレイヤー描画
    ctx.fillStyle = "rgba(241, 196, 15, 0.15)";
    ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y, 48, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 15; ctx.shadowColor = COLORS.player;
    ctx.fillStyle = COLORS.player;
    ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "white"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y, 22, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;

    // カウントダウン
    if (resumeCountdown > 0) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "white"; ctx.font = "bold 80px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(resumeCountdown, w/2, h/2);
      ctx.font = "bold 24px sans-serif"; ctx.fillStyle = COLORS.lightRed;
      ctx.fillText("VEHICLES READY...", w/2, h/2 + 70);
    }

    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  });

  const handleSelectSkill = () => { setIsLevelingUp(false); setLevel(prev => prev + 1); setResumeCountdown(3); };

  const resetGame = () => {
    pedsRef.current = []; carsRef.current = JSON.parse(JSON.stringify(INITIAL_CARS)); 
    setGameState('playing'); setFinalScore(null); signalTimerRef.current = 0;
    setPedestrianSignal(true); setIsBlinking(false); setIsLevelingUp(false);
    setResumeCountdown(0); setLevel(1); playerPosRef.current = { x: 75, y: 75 }; setPlayerPos({ x: 75, y: 75 }); setTime(0);
  };

  const getScoreString = (mins) => {
    const dayMins = mins % 1440;
    const h = Math.floor(dayMins / 60).toString().padStart(2, '0');
    const m = (dayMins % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  return (
    <div className="flex flex-col h-screen bg-black text-white font-sans overflow-hidden select-none">
      
      {/* HUD */}
      <div className="p-4 flex justify-between items-center z-20">
        <div className="flex flex-col gap-2">
          <div className="bg-neutral-900 border border-white/10 rounded-xl p-3 flex items-center gap-3 shadow-lg">
            <Clock className="w-5 h-5 text-yellow-400" />
            <div className="text-xl font-mono font-black tabular-nums tracking-tighter">
              {getScoreString(time)}
            </div>
          </div>
          {/* 発生倍率グラフ */}
          <div className="bg-neutral-900/80 border border-white/10 rounded-lg p-1 w-32 h-16 relative overflow-hidden">
            <div className="absolute top-1 left-1 text-[8px] text-neutral-400 font-bold flex items-center gap-1">
              <TrendingUp className="w-2 h-2" /> TRAFFIC FORECAST
            </div>
            <canvas ref={graphCanvasRef} width={120} height={40} className="w-full h-full mt-2" />
          </div>
        </div>

        <div className="flex flex-col items-center">
          <div className="text-[9px] font-black text-neutral-500 uppercase tracking-widest mb-1 italic text-center">Peak Management</div>
          <div className="flex gap-2 bg-neutral-900 p-1 rounded-full border border-white/5">
            <div className={`px-5 py-1 rounded-full text-[10px] font-black transition-all ${pedestrianSignal ? (isBlinking ? 'bg-green-500/50 text-white animate-pulse' : 'bg-green-500 text-black shadow-[0_0_15px_rgba(34,197,94,0.5)]') : 'text-neutral-600'}`}>
              {isBlinking ? 'BLINK' : 'WALK'}
            </div>
            <div className={`px-5 py-1 rounded-full text-[10px] font-black transition-all ${!pedestrianSignal ? 'bg-red-500 text-white shadow-[0_0_15px_rgba(239,68,68,0.5)]' : 'text-neutral-600'}`}>STOP</div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-[9px] text-neutral-500 font-black tracking-widest uppercase leading-none">Security Rank</div>
          <div className="text-lg font-black text-blue-400 tracking-tighter italic uppercase">LV.{level} Chief</div>
          <div className="flex flex-col items-end mt-1">
            <div className="text-[9px] text-green-400 font-mono">Spawn: x{metrics.spawnMultiplier.toFixed(2)}</div>
            <div className="text-[9px] text-orange-400 font-mono flex items-center gap-1">
              <FastForward className="w-2 h-2" /> Speed: x{metrics.speedMultiplier.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 relative flex items-center justify-center p-4">
        <div className="relative border-8 border-neutral-800 rounded-[3.5rem] overflow-hidden shadow-[0_0_80px_rgba(0,0,0,0.8)]">
          <canvas ref={canvasRef} width={600} height={600} className="max-w-full aspect-square bg-[#111]" />
          
          {gameState === 'playing' && !isLevelingUp && resumeCountdown === 0 && (
            <div className="absolute top-8 left-8 flex flex-col gap-2 pointer-events-none">
               <div className={`${metrics.intensity > 0.8 ? 'bg-red-600' : 'bg-blue-600'} text-white px-4 py-1 rounded-md text-[10px] font-black italic shadow-lg flex items-center gap-2 transition-colors duration-500`}>
                  {metrics.intensity > 0.8 ? <FastForward className="w-3 h-3 animate-pulse" /> : <TrendingUp className="w-3 h-3" />}
                  {metrics.intensity > 0.8 ? 'ラッシュアワー：歩行速度1.3x' : '安定警備中'}
               </div>
               <div className="bg-black/60 px-4 py-2 rounded-lg border border-white/10 text-[9px] font-bold text-white/80 backdrop-blur-md">
                  ・最小発生倍率を0.7に固定<br/>
                  ・ピーク時は群衆の歩行速度が加速
               </div>
            </div>
          )}
        </div>
      </div>

      {/* ACTIONS */}
      <div className="p-8 flex flex-col items-center gap-6 bg-neutral-950/80 backdrop-blur-sm z-20 border-t border-white/5">
        <div className="flex gap-12 items-end">
          <div className="flex flex-col items-center gap-2">
            <button className="w-14 h-14 bg-blue-800 rounded-full border-2 border-blue-400 shadow-lg active:scale-90 transition flex items-center justify-center">
              <Megaphone className="w-7 h-7 text-white" />
            </button>
            <span className="text-[9px] font-black text-blue-400 tracking-widest uppercase italic text-center leading-tight">Shout</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button className="w-20 h-20 bg-yellow-500 rounded-full border-4 border-yellow-100 shadow-2xl active:scale-95 transition flex items-center justify-center relative">
               <Shield className="w-10 h-10 text-white" />
            </button>
            <span className="text-xs font-black text-yellow-500 italic uppercase tracking-tighter text-center leading-tight">Aura Guard</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button className="w-14 h-14 bg-purple-800 rounded-full border-2 border-purple-400 shadow-lg active:scale-90 transition flex items-center justify-center">
              <Zap className="w-7 h-7 text-white" />
            </button>
            <span className="text-[9px] font-black text-purple-400 tracking-widest uppercase italic text-center leading-tight">Dash</span>
          </div>
        </div>
      </div>

      {/* LEVEL UP MODAL */}
      {isLevelingUp && (
        <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[150] flex items-center justify-center p-6 animate-in fade-in zoom-in-95 duration-300">
          <div className="max-w-md w-full">
            <div className="text-center mb-10">
              <div className="inline-block bg-yellow-400 text-black px-6 py-1 rounded-full text-xs font-black mb-3 animate-bounce tracking-widest uppercase">Promotion</div>
              <h2 className="text-4xl font-black italic tracking-tighter text-white">能力を選択</h2>
              <div className="h-1 w-20 bg-yellow-400 mx-auto mt-2" />
            </div>
            <div className="space-y-4">
              {skillOptions.map((skill) => (
                <button 
                  key={skill.id} onClick={handleSelectSkill}
                  className="w-full bg-neutral-800/50 border-2 border-white/10 p-5 rounded-3xl flex items-center gap-6 hover:border-yellow-400 hover:bg-neutral-800 transition group relative overflow-hidden"
                >
                  <div className="bg-black/60 p-4 rounded-2xl group-hover:scale-110 transition border border-white/5">{skill.icon}</div>
                  <div className="text-left">
                    <div className="font-black text-xl group-hover:text-yellow-400 transition tracking-tight">{skill.name}</div>
                    <div className="text-[10px] text-neutral-400 mt-1 uppercase font-bold tracking-widest">{skill.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER SCREEN */}
      {gameState === 'gameover' && (
        <div className="fixed inset-0 bg-red-950/98 backdrop-blur-3xl z-[200] flex items-center justify-center p-8 animate-in fade-in duration-500">
          <div className="max-w-md w-full text-center">
            <div className="bg-red-600 text-white p-10 rounded-full inline-block mb-10 shadow-[0_0_60px_rgba(220,38,38,0.7)] animate-bounce border-4 border-red-400">
              <Skull className="w-20 h-20" />
            </div>
            <h2 className="text-7xl font-black italic mb-2 text-white tracking-tighter uppercase drop-shadow-2xl leading-none">Dismissed</h2>
            <div className="bg-black/70 border-2 border-white/10 rounded-[2rem] p-8 mb-12 shadow-2xl">
              <div className="text-sm font-black tracking-[0.3em] uppercase text-yellow-400 mb-2">Service Record</div>
              <div className="text-5xl font-black text-white tracking-tight tabular-nums mb-4">
                {getScoreString(finalScore)}
              </div>
              <p className="text-neutral-400 text-[10px] font-bold uppercase tracking-widest leading-relaxed">重大な過失：接触事故の発生</p>
            </div>
            <button onClick={resetGame} className="w-full bg-white text-black py-7 rounded-3xl font-black text-3xl flex items-center justify-center gap-5 hover:bg-neutral-200 transition active:scale-95 shadow-xl">
              <RotateCcw className="w-10 h-10" /> RE-START
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;