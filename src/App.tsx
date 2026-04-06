/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Trophy, Info, Settings } from 'lucide-react';

// --- Types ---
interface Vector {
  x: number;
  y: number;
}

interface Entity {
  pos: Vector;
  vel: Vector;
  radius: number;
  color: string;
  opacity: number;
}

interface Fragment extends Entity {
  id: number;
  collected: boolean;
}

interface Hazard extends Entity {
  type: 'mist' | 'monolith' | 'repulsor' | 'vortex' | 'drain';
  id: number;
  pulsePhase?: number;
  speed?: number;
}

interface Particle extends Entity {
  life: number;
  maxLife: number;
}

// --- Constants ---
const FRICTION = 0.985;
const MIST_FRICTION = 0.92;
const PULSE_STRENGTH = 8;
const MAX_SPEED = 12;
const FRAGMENT_COUNT = 4;
const ENERGY_PER_PULSE = 4;
const ENERGY_PER_FRAGMENT = 15;
const MAX_LEVEL = 30;

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [gameState, setGameState] = useState<'start' | 'playing' | 'ended' | 'won'>('start');
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [energy, setEnergy] = useState(100);
  const [isMuted, setIsMuted] = useState(false);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [worldSize, setWorldSize] = useState({ width: 1200, height: 800 });
  
  // --- Audio Engine ---
  const initAudio = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
  };

  const playSound = useCallback((type: 'pulse' | 'collect' | 'collision' | 'mist' | 'fail' | 'repulse' | 'levelUp') => {
    if (isMuted || !audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);
    masterGain.gain.setValueAtTime(0.15, now);

    if (type === 'pulse') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.3);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      osc.stop(now + 0.3);
    } else if (type === 'collect') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      osc1.frequency.exponentialRampToValueAtTime(1760, now + 0.1);
      osc2.frequency.setValueAtTime(1320, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(masterGain);
      osc1.start();
      osc2.start();
      osc1.stop(now + 0.6);
      osc2.stop(now + 0.6);
    } else if (type === 'collision') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(60, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      osc.stop(now + 0.1);
    } else if (type === 'mist') {
      const filter = ctx.createBiquadFilter();
      const noise = ctx.createBufferSource();
      const bufferSize = ctx.sampleRate * 0.2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      noise.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      noise.start();
    } else if (type === 'fail') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.linearRampToValueAtTime(40, now + 1);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.linearRampToValueAtTime(0, now + 1);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      osc.stop(now + 1);
    } else if (type === 'repulse') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      osc.stop(now + 0.1);
    } else if (type === 'levelUp') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.5);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      osc.stop(now + 0.5);
    }
  }, [isMuted]);

  // Game Objects Refs
  const playerRef = useRef<Entity>({
    pos: { x: 600, y: 400 },
    vel: { x: 0, y: 0 },
    radius: 12,
    color: '#5A5A40',
    opacity: 1
  });
  
  const fragmentsRef = useRef<Fragment[]>([]);
  const hazardsRef = useRef<Hazard[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const requestRef = useRef<number>(null);
  const mouseRef = useRef<Vector>({ x: 0, y: 0 });
  const inMistRef = useRef<boolean>(false);

  // --- Initialization ---
  const initLevel = useCallback((lvl: number, currentWorldSize = worldSize) => {
    const frags: Fragment[] = [];
    const baseFrags = FRAGMENT_COUNT + Math.floor(lvl / 2);
    for (let i = 0; i < baseFrags; i++) {
      frags.push({
        id: Math.random(),
        pos: {
          x: Math.random() * (currentWorldSize.width - 100) + 50,
          y: Math.random() * (currentWorldSize.height - 100) + 50
        },
        vel: { x: (Math.random() - 0.5) * (0.5 + lvl * 0.05), y: (Math.random() - 0.5) * (0.5 + lvl * 0.05) },
        radius: 6,
        color: '#D4AF37',
        opacity: 0.8,
        collected: false
      });
    }
    fragmentsRef.current = frags;

    const hazards: Hazard[] = [];
    // Add Mists (Slow Zones)
    const mistCount = Math.min(lvl + 1, 15);
    for (let i = 0; i < mistCount; i++) {
      hazards.push({
        id: Math.random(),
        type: 'mist',
        pos: {
          x: Math.random() * (currentWorldSize.width - 200) + 100,
          y: Math.random() * (currentWorldSize.height - 200) + 100
        },
        vel: { x: 0, y: 0 },
        radius: 50 + Math.random() * 70,
        color: 'rgba(90, 90, 64, 0.08)',
        opacity: 1
      });
    }

    // Add Monoliths
    const monolithCount = Math.min(lvl + 2, 35);
    for (let i = 0; i < monolithCount; i++) {
      const isMoving = lvl >= 4 && Math.random() > 0.6;
      hazards.push({
        id: Math.random(),
        type: 'monolith',
        pos: {
          x: Math.random() * (currentWorldSize.width - 200) + 100,
          y: Math.random() * (currentWorldSize.height - 200) + 100
        },
        vel: isMoving ? { x: (Math.random() - 0.5) * 1.5, y: (Math.random() - 0.5) * 1.5 } : { x: 0, y: 0 },
        radius: 12 + Math.random() * 30,
        color: 'rgba(44, 44, 42, 0.1)',
        opacity: 1
      });
    }

    // Add Repulsors
    if (lvl >= 2) {
      const repulsorCount = Math.min(Math.floor(lvl / 2), 10);
      for (let i = 0; i < repulsorCount; i++) {
        hazards.push({
          id: Math.random(),
          type: 'repulsor',
          pos: {
            x: Math.random() * (currentWorldSize.width - 200) + 100,
            y: Math.random() * (currentWorldSize.height - 200) + 100
          },
          vel: { x: 0, y: 0 },
          radius: 80 + Math.random() * 40,
          color: 'rgba(212, 175, 55, 0.15)',
          opacity: 1,
          pulsePhase: Math.random() * Math.PI * 2
        });
      }
    }

    // Add Vortexes
    if (lvl >= 3) {
      const vortexCount = Math.min(Math.floor(lvl / 3), 6);
      for (let i = 0; i < vortexCount; i++) {
        hazards.push({
          id: Math.random(),
          type: 'vortex',
          pos: {
            x: Math.random() * (currentWorldSize.width - 200) + 100,
            y: Math.random() * (currentWorldSize.height - 200) + 100
          },
          vel: { x: 0, y: 0 },
          radius: 100 + Math.random() * 50,
          color: 'rgba(90, 90, 64, 0.1)',
          opacity: 1,
          pulsePhase: Math.random() * Math.PI * 2
        });
      }
    }

    // Add Energy Drain Zones
    if (lvl >= 5) {
      const drainCount = Math.min(Math.floor(lvl / 4), 5);
      for (let i = 0; i < drainCount; i++) {
        hazards.push({
          id: Math.random(),
          type: 'drain',
          pos: {
            x: Math.random() * (currentWorldSize.width - 200) + 100,
            y: Math.random() * (currentWorldSize.height - 200) + 100
          },
          vel: { x: 0, y: 0 },
          radius: 70 + Math.random() * 30,
          color: 'rgba(120, 60, 60, 0.1)',
          opacity: 1
        });
      }
    }
    hazardsRef.current = hazards;

    playerRef.current.pos = { x: currentWorldSize.width / 2, y: currentWorldSize.height / 2 };
    playerRef.current.vel = { x: 0, y: 0 };
    setEnergy(100);
  }, [worldSize]);

  const startGame = () => {
    initAudio();
    setGameState('playing');
    setScore(0);
    setLevel(1);
    initLevel(1);
  };

  const nextLevel = useCallback(() => {
    if (level >= MAX_LEVEL) {
      setGameState('won');
      return;
    }
    setLevel(prev => prev + 1);
    initLevel(level + 1);
    setShowLevelUp(true);
    playSound('levelUp');
    setTimeout(() => setShowLevelUp(false), 2000);
  }, [level, initLevel, playSound]);

  // --- Physics & Rendering ---
  const update = useCallback(() => {
    if (gameState !== 'playing') return;

    const player = playerRef.current;
    
    // Update Player
    player.pos.x += player.vel.x;
    player.pos.y += player.vel.y;
    
    // Apply Friction
    let currentFriction = FRICTION;
    let currentlyInMist = false;
    
    // Check Hazards
    hazardsRef.current.forEach(hazard => {
      // Update Moving Hazards
      if (hazard.vel.x !== 0 || hazard.vel.y !== 0) {
        hazard.pos.x += hazard.vel.x;
        hazard.pos.y += hazard.vel.y;
        if (hazard.pos.x < hazard.radius || hazard.pos.x > worldSize.width - hazard.radius) hazard.vel.x *= -1;
        if (hazard.pos.y < hazard.radius || hazard.pos.y > worldSize.height - hazard.radius) hazard.vel.y *= -1;
      }

      const dx = player.pos.x - hazard.pos.x;
      const dy = player.pos.y - hazard.pos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (hazard.type === 'mist') {
        if (dist < hazard.radius) {
          currentFriction = MIST_FRICTION;
          currentlyInMist = true;
          if (Math.random() > 0.9) {
            particlesRef.current.push({
              pos: { x: player.pos.x + (Math.random() - 0.5) * 10, y: player.pos.y + (Math.random() - 0.5) * 10 },
              vel: { x: 0, y: -0.5 },
              radius: 1,
              color: '#5A5A40',
              opacity: 0.3,
              life: 20,
              maxLife: 20
            });
          }
        }
      } else if (hazard.type === 'monolith') {
        if (dist < player.radius + hazard.radius) {
          const nx = dx / dist;
          const ny = dy / dist;
          player.pos.x = hazard.pos.x + nx * (player.radius + hazard.radius);
          player.pos.y = hazard.pos.y + ny * (player.radius + hazard.radius);
          const dot = player.vel.x * nx + player.vel.y * ny;
          player.vel.x = (player.vel.x - 2 * dot * nx) * 0.8;
          player.vel.y = (player.vel.y - 2 * dot * ny) * 0.8;
          playSound('collision');
          for (let i = 0; i < 5; i++) {
            particlesRef.current.push({
              pos: { x: player.pos.x - nx * player.radius, y: player.pos.y - ny * player.radius },
              vel: { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 },
              radius: 1,
              color: '#2C2C2A',
              opacity: 0.5,
              life: 15,
              maxLife: 15
            });
          }
        }
      } else if (hazard.type === 'repulsor') {
        if (dist < hazard.radius) {
          const force = (1 - dist / hazard.radius) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          player.vel.x += nx * force;
          player.vel.y += ny * force;
          if (Math.random() > 0.98) playSound('repulse');
          
          // Repulsor pulse update
          if (hazard.pulsePhase !== undefined) hazard.pulsePhase += 0.05;
        }
      } else if (hazard.type === 'vortex') {
        if (dist < hazard.radius) {
          const force = (1 - dist / hazard.radius) * 0.25;
          const nx = dx / dist;
          const ny = dy / dist;
          player.vel.x -= nx * force;
          player.vel.y -= ny * force;
          if (hazard.pulsePhase !== undefined) hazard.pulsePhase += 0.1;
        }
      } else if (hazard.type === 'drain') {
        if (dist < hazard.radius) {
          setEnergy(e => Math.max(0, e - 0.1));
          if (Math.random() > 0.95) {
            particlesRef.current.push({
              pos: { x: player.pos.x, y: player.pos.y },
              vel: { x: (Math.random() - 0.5) * 1, y: (Math.random() - 0.5) * 1 },
              radius: 2,
              color: '#783C3C',
              opacity: 0.6,
              life: 30,
              maxLife: 30
            });
          }
        }
      }
    });

    // Mist Sound Logic
    if (currentlyInMist && !inMistRef.current) {
      playSound('mist');
    }
    inMistRef.current = currentlyInMist;

    player.vel.x *= currentFriction;
    player.vel.y *= currentFriction;

    // Boundary Bounce
    if (player.pos.x < player.radius) {
      player.pos.x = player.radius;
      player.vel.x *= -0.5;
      if (Math.abs(player.vel.x) > 0.5) playSound('collision');
    } else if (player.pos.x > worldSize.width - player.radius) {
      player.pos.x = worldSize.width - player.radius;
      player.vel.x *= -0.5;
      if (Math.abs(player.vel.x) > 0.5) playSound('collision');
    }
    if (player.pos.y < player.radius) {
      player.pos.y = player.radius;
      player.vel.y *= -0.5;
      if (Math.abs(player.vel.y) > 0.5) playSound('collision');
    } else if (player.pos.y > worldSize.height - player.radius) {
      player.pos.y = worldSize.height - player.radius;
      player.vel.y *= -0.5;
      if (Math.abs(player.vel.y) > 0.5) playSound('collision');
    }

    // Update Fragments
    fragmentsRef.current.forEach(frag => {
      if (frag.collected) return;
      frag.pos.x += frag.vel.x;
      frag.pos.y += frag.vel.y;
      if (frag.pos.x < frag.radius || frag.pos.x > worldSize.width - frag.radius) frag.vel.x *= -1;
      if (frag.pos.y < frag.radius || frag.pos.y > worldSize.height - frag.radius) frag.vel.y *= -1;
      const dx = player.pos.x - frag.pos.x;
      const dy = player.pos.y - frag.pos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < player.radius + frag.radius) {
        frag.collected = true;
        setScore(s => s + 10);
        setEnergy(e => Math.min(100, e + ENERGY_PER_FRAGMENT));
        playSound('collect');
        for (let i = 0; i < 12; i++) {
          particlesRef.current.push({
            pos: { ...frag.pos },
            vel: { x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4 },
            radius: Math.random() * 3,
            color: frag.color,
            opacity: 1,
            life: 40,
            maxLife: 40
          });
        }
      }
    });

    // Check Level Complete
    if (fragmentsRef.current.every(f => f.collected)) {
      nextLevel();
    }

    // Global Energy Decay (Increases with level)
    if (level > 3) {
      const decay = (level - 3) * 0.005;
      setEnergy(e => {
        const next = Math.max(0, e - decay);
        if (next <= 0 && e > 0) {
          setGameState('ended');
          playSound('fail');
        }
        return next;
      });
    }

    // Update Particles
    particlesRef.current = particlesRef.current.filter(p => {
      p.pos.x += p.vel.x;
      p.pos.y += p.vel.y;
      p.life--;
      p.opacity = p.life / p.maxLife;
      return p.life > 0;
    });

    draw();
    requestRef.current = requestAnimationFrame(update);
  }, [gameState, nextLevel, playSound]);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Background Grid (Subtle)
    ctx.strokeStyle = 'rgba(90, 90, 64, 0.03)';
    ctx.lineWidth = 1;
    const gridSize = 60;
    for (let x = 0; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Draw Hazards
    hazardsRef.current.forEach(hazard => {
      if (hazard.type === 'mist') {
        const gradient = ctx.createRadialGradient(
          hazard.pos.x, hazard.pos.y, 0,
          hazard.pos.x, hazard.pos.y, hazard.radius
        );
        gradient.addColorStop(0, 'rgba(90, 90, 64, 0.12)');
        gradient.addColorStop(1, 'rgba(90, 90, 64, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (hazard.type === 'monolith') {
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(44, 44, 42, 0.05)';
        ctx.strokeStyle = 'rgba(44, 44, 42, 0.1)';
        ctx.lineWidth = 1;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius * 0.7, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(44, 44, 42, 0.05)';
        ctx.stroke();
      } else if (hazard.type === 'repulsor') {
        const pulse = Math.sin(hazard.pulsePhase || 0) * 10;
        const gradient = ctx.createRadialGradient(
          hazard.pos.x, hazard.pos.y, 0,
          hazard.pos.x, hazard.pos.y, hazard.radius + pulse
        );
        gradient.addColorStop(0, 'rgba(212, 175, 55, 0.2)');
        gradient.addColorStop(1, 'rgba(212, 175, 55, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius + pulse, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#D4AF37';
        ctx.fill();
      } else if (hazard.type === 'vortex') {
        const pulse = Math.sin(hazard.pulsePhase || 0) * 15;
        const gradient = ctx.createRadialGradient(
          hazard.pos.x, hazard.pos.y, 0,
          hazard.pos.x, hazard.pos.y, hazard.radius + pulse
        );
        gradient.addColorStop(0, 'rgba(90, 90, 64, 0)');
        gradient.addColorStop(0.8, 'rgba(90, 90, 64, 0.15)');
        gradient.addColorStop(1, 'rgba(90, 90, 64, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius + pulse, 0, Math.PI * 2);
        ctx.fill();
        
        // Swirl effect
        ctx.save();
        ctx.translate(hazard.pos.x, hazard.pos.y);
        ctx.rotate(hazard.pulsePhase || 0);
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(0, 20, -10, 0);
        ctx.strokeStyle = 'rgba(90, 90, 64, 0.2)';
        ctx.stroke();
        ctx.restore();
      } else if (hazard.type === 'drain') {
        const gradient = ctx.createRadialGradient(
          hazard.pos.x, hazard.pos.y, 0,
          hazard.pos.x, hazard.pos.y, hazard.radius
        );
        gradient.addColorStop(0, 'rgba(120, 60, 60, 0.2)');
        gradient.addColorStop(1, 'rgba(120, 60, 60, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, hazard.radius, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.beginPath();
        ctx.arc(hazard.pos.x, hazard.pos.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = '#783C3C';
        ctx.fill();
      }
    });

    // Draw Fragments
    fragmentsRef.current.forEach(frag => {
      if (frag.collected) return;
      ctx.beginPath();
      ctx.arc(frag.pos.x, frag.pos.y, frag.radius, 0, Math.PI * 2);
      ctx.fillStyle = frag.color;
      ctx.globalAlpha = frag.opacity;
      ctx.shadowBlur = 15;
      ctx.shadowColor = frag.color;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Draw Particles
    particlesRef.current.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.opacity;
      ctx.fill();
    });

    // Draw Player
    const player = playerRef.current;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(player.pos.x, player.pos.y, player.radius, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.shadowBlur = 25;
    ctx.shadowColor = 'rgba(90, 90, 64, 0.3)';
    ctx.fill();
    ctx.shadowBlur = 0;

    // Pulse Ring
    ctx.beginPath();
    ctx.arc(mouseRef.current.x, mouseRef.current.y, 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(90, 90, 64, 0.2)';
    ctx.stroke();
  };

  const handleInteraction = (e: React.MouseEvent | React.TouchEvent) => {
    if (gameState !== 'playing') return;
    initAudio();

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;
    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }
    const x = (clientX - rect.left) * (canvas.width / rect.width);
    const y = (clientY - rect.top) * (canvas.height / rect.height);

    const player = playerRef.current;
    const dx = player.pos.x - x;
    const dy = player.pos.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) return;

    // Energy Check
    if (energy < ENERGY_PER_PULSE) return;
    setEnergy(prev => {
      const next = prev - ENERGY_PER_PULSE;
      if (next <= 0) {
        setGameState('ended');
        playSound('fail');
        return 0;
      }
      return next;
    });

    const force = PULSE_STRENGTH;
    player.vel.x += (dx / dist) * force;
    player.vel.y += (dy / dist) * force;
    playSound('pulse');
    const speed = Math.sqrt(player.vel.x ** 2 + player.vel.y ** 2);
    if (speed > MAX_SPEED) {
      player.vel.x = (player.vel.x / speed) * MAX_SPEED;
      player.vel.y = (player.vel.y / speed) * MAX_SPEED;
    }
    for (let i = 0; i < 8; i++) {
      particlesRef.current.push({
        pos: { x, y },
        vel: { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 },
        radius: Math.random() * 2,
        color: 'rgba(90, 90, 64, 0.4)',
        opacity: 0.5,
        life: 20,
        maxLife: 20
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    mouseRef.current = {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setWorldSize({ width, height });
        if (gameState === 'playing') {
          // Keep player in bounds on resize
          const player = playerRef.current;
          player.pos.x = Math.min(player.pos.x, width - player.radius);
          player.pos.y = Math.min(player.pos.y, height - player.radius);
        }
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [gameState]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(update);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [update]);

  useEffect(() => {
    if (score > highScore) setHighScore(score);
  }, [score, highScore]);

  return (
    <div ref={containerRef} className="relative w-full h-screen flex items-center justify-center bg-[#F5F5F0] overflow-hidden select-none touch-none">
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-20">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-[#D4AF37] blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-[#5A5A40] blur-[120px]" />
      </div>

      <canvas
        ref={canvasRef}
        width={worldSize.width}
        height={worldSize.height}
        className="w-full h-full cursor-none"
        onMouseDown={handleInteraction}
        onMouseMove={handleMouseMove}
        onTouchStart={handleInteraction}
      />

      {/* Energy Bar */}
      <div className="absolute bottom-8 sm:bottom-12 left-1/2 -translate-x-1/2 w-48 sm:w-64 h-1 bg-[#5A5A40]/10 rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: '100%' }}
          animate={{ width: `${energy}%` }}
          className="h-full bg-[#5A5A40]"
        />
        <div className="absolute top-[-20px] left-0 w-full text-center text-[7px] sm:text-[8px] uppercase tracking-[0.2em] font-bold opacity-30">Pulse Energy</div>
      </div>

      <div className="absolute top-0 left-0 w-full p-4 sm:p-8 flex justify-between items-start pointer-events-none">
        <div className="flex flex-col gap-1">
          <span className="text-[8px] sm:text-[10px] uppercase tracking-[0.2em] font-semibold opacity-40">BallCollision</span>
          <h1 className="text-2xl sm:text-4xl font-serif italic font-light">Level {level}</h1>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-[8px] sm:text-[10px] uppercase tracking-[0.2em] font-semibold opacity-40">Fragments</span>
          <div className="text-2xl sm:text-4xl font-serif font-light tabular-nums">{score}</div>
        </div>
      </div>

      <AnimatePresence>
        {showLevelUp && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 1.2 }}
            className="absolute top-1/3 left-1/2 -translate-x-1/2 pointer-events-none z-40"
          >
            <h2 className="text-4xl sm:text-6xl font-serif italic font-light text-[#5A5A40]">Level {level}</h2>
            <div className="text-center text-[8px] sm:text-[10px] uppercase tracking-[0.4em] opacity-40 mt-2">Ascending</div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(gameState === 'start' || gameState === 'ended' || gameState === 'won') && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center z-50 bg-[#F5F5F0]/80 backdrop-blur-sm p-4"
          >
            <div className="max-w-md w-full p-6 sm:p-12 text-center flex flex-col items-center gap-6 sm:gap-8">
              <motion.div
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
              >
                <h1 className="text-5xl sm:text-7xl font-serif italic font-light mb-2">
                  {gameState === 'start' ? 'Aura' : gameState === 'won' ? 'Ascended' : 'Dissipated'}
                </h1>
                <p className="text-xs sm:text-sm tracking-wide opacity-60 leading-relaxed">
                  {gameState === 'start' 
                    ? 'A minimalist physics journey. Pulse the space around you to navigate and collect fragments.' 
                    : gameState === 'won'
                    ? `You have reached the final plane. You collected ${score} fragments of light across ${MAX_LEVEL} levels.`
                    : `Your aura has dissipated at Level ${level}. You collected ${score} fragments of light.`}
                </p>
              </motion.div>

              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={startGame}
                className="group relative flex items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full border border-[#5A5A40]/20 bg-white shadow-xl transition-all hover:bg-[#5A5A40] hover:text-white"
              >
                {gameState === 'start' ? <Play className="w-6 h-6 sm:w-8 sm:h-8 fill-current" /> : <RotateCcw className="w-6 h-6 sm:w-8 sm:h-8" />}
              </motion.button>

              <div className="flex gap-8 sm:gap-12 opacity-40 text-[8px] sm:text-[10px] uppercase tracking-[0.2em] font-semibold">
                <div className="flex items-center gap-2">
                  <Trophy className="w-3 h-3" />
                  Best: {highScore}
                </div>
                <div className="flex items-center gap-2">
                  <Info className="w-3 h-3" />
                  {MAX_LEVEL} Levels
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute top-4 sm:top-8 right-4 sm:right-32 pointer-events-auto flex gap-2 sm:gap-4">
        <button 
          onClick={() => setIsMuted(!isMuted)}
          className="p-2 sm:p-3 rounded-full glass-card hover:bg-[#5A5A40] hover:text-white transition-colors bg-white/50"
        >
          {isMuted ? <Settings className="w-4 h-4 sm:w-5 sm:h-5 opacity-50" /> : <Settings className="w-4 h-4 sm:w-5 sm:h-5" />}
        </button>
        <button 
          onClick={() => setGameState('start')}
          className="p-2 sm:p-3 rounded-full glass-card hover:bg-[#5A5A40] hover:text-white transition-colors bg-white/50"
        >
          <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>

      <div className="absolute bottom-8 w-full px-8 flex justify-between items-end pointer-events-none opacity-30 text-[9px] uppercase tracking-[0.3em]">
        <div>System: Stable</div>
        <div>Designed for Ethereal Experiences</div>
      </div>
    </div>
  );
}
