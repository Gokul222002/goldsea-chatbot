/**
 * GoldSea AI — Declarative Theme & Customization Engine
 * Single source of truth for all 32 themes, 16 accents + custom hex,
 * visual typography/layout preferences, WCAG contrast helpers,
 * zero-FOUC application, dynamic theme-color / manifest, and guest<->account sync.
 *
 * Adding a new theme only requires adding ONE object to THEMES below.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'goldsea_appearance_v1';

  const ACCENTS = [
    { id: 'emerald', name: 'Emerald', hex: '#22c55e' },
    { id: 'mint',    name: 'Mint',    hex: '#34d399' },
    { id: 'teal',    name: 'Teal',    hex: '#14b8a6' },
    { id: 'cyan',    name: 'Cyan',    hex: '#06b6d4' },
    { id: 'sky',     name: 'Sky Blue',hex: '#0ea5e9' },
    { id: 'blue',    name: 'Blue',    hex: '#3b82f6' },
    { id: 'indigo',  name: 'Indigo',  hex: '#6366f1' },
    { id: 'violet',  name: 'Violet',  hex: '#8b5cf6' },
    { id: 'purple',  name: 'Purple',  hex: '#a855f7' },
    { id: 'magenta', name: 'Magenta', hex: '#d946ef' },
    { id: 'pink',    name: 'Pink',    hex: '#ec4899' },
    { id: 'rose',    name: 'Rose',    hex: '#f43f5e' },
    { id: 'red',     name: 'Red',     hex: '#ef4444' },
    { id: 'orange',  name: 'Orange',  hex: '#f97316' },
    { id: 'amber',   name: 'Amber',   hex: '#f59e0b' },
    { id: 'gold',    name: 'Gold',    hex: '#eab308' },
  ];

  // 32 polished themes (22 Dark, 10 Light) across 6 groups
  const THEMES = [
    // --- CLASSIC (Minimal / Plain / Decent) ---
    {
      id: 'clean-dark', name: 'Clean Dark', group: 'Classic', mode: 'dark', tags: ['dark', 'minimal'],
      defaultAccent: 'blue', defaultBg: 'none',
      tokens: {
        bg: '#111317', bgElevated: '#171a20', surface: '#1c2028', surface2: '#252a34',
        border: '#2f3542', borderStrong: '#444d5e', text: '#f3f4f6', textMuted: '#b0b8c5', textSubtle: '#919bab',
        success: '#34d399', danger: '#f87171', warning: '#fbbf24',
        bubbleUser: '#202b3d', bubbleAi: '#191c22', codeBg: '#0c0e12',
        gradient1: '#1d2432', gradient2: '#14171d', glow: 'rgba(59, 130, 246, 0.16)',
      }
    },
    {
      id: 'clean-light', name: 'Clean Light', group: 'Classic', mode: 'light', tags: ['light', 'minimal'],
      defaultAccent: 'blue', defaultBg: 'none',
      tokens: {
        bg: '#f8fafc', bgElevated: '#ffffff', surface: '#ffffff', surface2: '#f1f5f9',
        border: '#d6dde6', borderStrong: '#94a3b8', text: '#0f172a', textMuted: '#475569', textSubtle: '#5b6779',
        success: '#047857', danger: '#b91c1c', warning: '#a16207',
        bubbleUser: '#e8f1ff', bubbleAi: '#f4f6f9', codeBg: '#0f172a',
        gradient1: '#e0ecff', gradient2: '#f8fafc', glow: 'rgba(37, 99, 235, 0.12)',
      }
    },
    {
      id: 'pure-black', name: 'Pure Black', group: 'Classic', mode: 'dark', tags: ['dark', 'minimal'],
      defaultAccent: 'cyan', defaultBg: 'none',
      tokens: {
        bg: '#000000', bgElevated: '#080808', surface: '#0e0e10', surface2: '#18181b',
        border: '#27272a', borderStrong: '#3f3f46', text: '#fafafa', textMuted: '#b4b4bc', textSubtle: '#94949e',
        success: '#34d399', danger: '#f87171', warning: '#fbbf24',
        bubbleUser: '#142026', bubbleAi: '#0c0c0e', codeBg: '#050506',
        gradient1: '#0b1418', gradient2: '#000000', glow: 'rgba(6, 182, 212, 0.18)',
      }
    },
    {
      id: 'soft-gray', name: 'Soft Gray', group: 'Classic', mode: 'light', tags: ['light', 'minimal'],
      defaultAccent: 'indigo', defaultBg: 'none',
      tokens: {
        bg: '#eceff3', bgElevated: '#f4f6f8', surface: '#fafbfc', surface2: '#e2e6ec',
        border: '#cbd2dc', borderStrong: '#8e99aa', text: '#181d25', textMuted: '#454e5d', textSubtle: '#586172',
        success: '#047857', danger: '#b91c1c', warning: '#a16207',
        bubbleUser: '#dfe4f7', bubbleAi: '#f7f8fa', codeBg: '#161b24',
        gradient1: '#dde3ee', gradient2: '#eceff3', glow: 'rgba(79, 70, 229, 0.12)',
      }
    },
    {
      id: 'paper', name: 'Paper', group: 'Classic', mode: 'light', tags: ['light', 'minimal'],
      defaultAccent: 'amber', defaultBg: 'none',
      tokens: {
        bg: '#f7f3eb', bgElevated: '#fbf8f2', surface: '#fffdf8', surface2: '#efe9dc',
        border: '#ddd4c3', borderStrong: '#9f9480', text: '#241f18', textMuted: '#584f42', textSubtle: '#695f50',
        success: '#166534', danger: '#991b1b', warning: '#92400e',
        bubbleUser: '#f3e6cc', bubbleAi: '#fbf7ef', codeBg: '#231e17',
        gradient1: '#f0e7d6', gradient2: '#f7f3eb', glow: 'rgba(180, 83, 9, 0.12)',
      }
    },
    {
      id: 'slate', name: 'Slate', group: 'Classic', mode: 'dark', tags: ['dark', 'minimal'],
      defaultAccent: 'sky', defaultBg: 'none',
      tokens: {
        bg: '#0f172a', bgElevated: '#152036', surface: '#1b2840', surface2: '#24344f',
        border: '#324563', borderStrong: '#4c658a', text: '#f1f5f9', textMuted: '#b5c2d4', textSubtle: '#94a6be',
        success: '#34d399', danger: '#f87171', warning: '#fbbf24',
        bubbleUser: '#1c3554', bubbleAi: '#152238', codeBg: '#09101d',
        gradient1: '#1e3a5f', gradient2: '#0f172a', glow: 'rgba(14, 165, 233, 0.2)',
      }
    },

    // --- SIGNATURE (Default Green Family) ---
    {
      id: 'spider-green', name: 'Spider Green', group: 'Signature', mode: 'dark', tags: ['dark'],
      defaultAccent: 'emerald', defaultBg: 'spider',
      tokens: {
        bg: '#060d09', bgElevated: '#0a140e', surface: '#0e1c14', surface2: '#183024',
        border: '#1c3828', borderStrong: '#2e5d42', text: '#f1f5f9', textMuted: '#a6bab0', textSubtle: '#839d90',
        success: '#4ade80', danger: '#f87171', warning: '#fbbf24',
        bubbleUser: '#103520', bubbleAi: '#0c1811', codeBg: '#08100b',
        gradient1: '#103821', gradient2: '#060d09', glow: 'rgba(34, 197, 94, 0.28)',
      }
    },
    {
      id: 'emerald-night', name: 'Emerald Night', group: 'Signature', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'mint', defaultBg: 'gradient',
      tokens: {
        bg: '#04120e', bgElevated: '#081d17', surface: '#0d261f', surface2: '#13352b',
        border: '#1c4a3d', borderStrong: '#2e6f5c', text: '#ecfdf5', textMuted: '#9dd0c0', textSubtle: '#7fb3a3',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#0f3f31', bubbleAi: '#0a201a', codeBg: '#030d0a',
        gradient1: '#0a4033', gradient2: '#041a18', glow: 'rgba(52, 211, 153, 0.28)',
      }
    },
    {
      id: 'forest', name: 'Forest', group: 'Signature', mode: 'dark', tags: ['dark'],
      defaultAccent: 'emerald', defaultBg: 'gradient',
      tokens: {
        bg: '#0c140c', bgElevated: '#131f13', surface: '#182718', surface2: '#223522',
        border: '#2e472e', borderStrong: '#446844', text: '#f0f5ef', textMuted: '#afc2ad', textSubtle: '#8fa68d',
        success: '#4ade80', danger: '#f87171', warning: '#eab308',
        bubbleUser: '#233b22', bubbleAi: '#142014', codeBg: '#070d07',
        gradient1: '#1d361d', gradient2: '#0c140c', glow: 'rgba(74, 222, 128, 0.2)',
      }
    },
    {
      id: 'matcha', name: 'Matcha', group: 'Signature', mode: 'light', tags: ['light'],
      defaultAccent: 'emerald', defaultBg: 'gradient',
      tokens: {
        bg: '#f2f7ef', bgElevated: '#f8fbf6', surface: '#ffffff', surface2: '#e4efe0',
        border: '#c7d9c0', borderStrong: '#84a679', text: '#1a2818', textMuted: '#425840', textSubtle: '#51694f',
        success: '#15803d', danger: '#b91c1c', warning: '#a16207',
        bubbleUser: '#d7ebd0', bubbleAi: '#f7fbf5', codeBg: '#162415',
        gradient1: '#dcecd5', gradient2: '#f2f7ef', glow: 'rgba(22, 163, 74, 0.14)',
      }
    },

    // --- COOL ---
    {
      id: 'ocean-blue', name: 'Ocean Blue', group: 'Cool', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'sky', defaultBg: 'gradient',
      tokens: {
        bg: '#061321', bgElevated: '#0a1c30', surface: '#0f253d', surface2: '#173454',
        border: '#20456c', borderStrong: '#346699', text: '#edf6ff', textMuted: '#a2c2e2', textSubtle: '#84a6cb',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#123e68', bubbleAi: '#0c1f34', codeBg: '#040d17',
        gradient1: '#0e3c6b', gradient2: '#052236', glow: 'rgba(14, 165, 233, 0.28)',
      }
    },
    {
      id: 'deep-sea', name: 'Deep Sea', group: 'Cool', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'teal', defaultBg: 'gradient',
      tokens: {
        bg: '#03151a', bgElevated: '#071f26', surface: '#0b2932', surface2: '#123a46',
        border: '#194d5c', borderStrong: '#2a6f83', text: '#e9fbff', textMuted: '#99c9d4', textSubtle: '#7cb0bd',
        success: '#2dd4bf', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#0f4450', bubbleAi: '#08222a', codeBg: '#020e12',
        gradient1: '#0a4452', gradient2: '#031922', glow: 'rgba(20, 184, 166, 0.3)',
      }
    },
    {
      id: 'arctic', name: 'Arctic', group: 'Cool', mode: 'light', tags: ['light', 'minimal'],
      defaultAccent: 'cyan', defaultBg: 'gradient',
      tokens: {
        bg: '#eff7fb', bgElevated: '#f6fbfe', surface: '#ffffff', surface2: '#e1f0f7',
        border: '#c2dae6', borderStrong: '#7aa9bf', text: '#0d222e', textMuted: '#3b5868', textSubtle: '#4a6879',
        success: '#0f766e', danger: '#b91c1c', warning: '#a16207',
        bubbleUser: '#d4edf7', bubbleAi: '#f5fbfd', codeBg: '#0d1f2b',
        gradient1: '#d9eff9', gradient2: '#eff7fb', glow: 'rgba(8, 145, 178, 0.14)',
      }
    },
    {
      id: 'midnight-indigo', name: 'Midnight Indigo', group: 'Cool', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'indigo', defaultBg: 'gradient',
      tokens: {
        bg: '#0c0e1e', bgElevated: '#12162d', surface: '#181d3a', surface2: '#22284f',
        border: '#2f3868', borderStrong: '#4a5796', text: '#eef0ff', textMuted: '#b1b7e0', textSubtle: '#9199c7',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#252c62', bubbleAi: '#141933', codeBg: '#070914',
        gradient1: '#232864', gradient2: '#100e2a', glow: 'rgba(99, 102, 241, 0.3)',
      }
    },
    {
      id: 'twilight-purple', name: 'Twilight Purple', group: 'Cool', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'violet', defaultBg: 'gradient',
      tokens: {
        bg: '#130c1f', bgElevated: '#1b122c', surface: '#221836', surface2: '#2f214a',
        border: '#412e64', borderStrong: '#614691', text: '#f5efff', textMuted: '#c2b0e0', textSubtle: '#a592c7',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#38245e', bubbleAi: '#1c132e', codeBg: '#0c0714',
        gradient1: '#3b1e66', gradient2: '#16102d', glow: 'rgba(139, 92, 246, 0.3)',
      }
    },

    // --- WARM ---
    {
      id: 'sunset', name: 'Sunset', group: 'Warm', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'orange', defaultBg: 'gradient',
      tokens: {
        bg: '#1a0e0e', bgElevated: '#241414', surface: '#2d1a19', surface2: '#3d2421',
        border: '#52312d', borderStrong: '#7a4b44', text: '#fff2ee', textMuted: '#dbb7ae', textSubtle: '#bf988f',
        success: '#4ade80', danger: '#fda4af', warning: '#fcd34d',
        bubbleUser: '#4c261f', bubbleAi: '#261515', codeBg: '#120808',
        gradient1: '#5e241b', gradient2: '#2d1226', glow: 'rgba(249, 115, 22, 0.3)',
      }
    },
    {
      id: 'desert', name: 'Desert', group: 'Warm', mode: 'light', tags: ['light'],
      defaultAccent: 'orange', defaultBg: 'gradient',
      tokens: {
        bg: '#f8f0e4', bgElevated: '#fcf7f0', surface: '#fffcf7', surface2: '#efe1cc',
        border: '#dbc5a8', borderStrong: '#a58a68', text: '#2c1f12', textMuted: '#5f4935', textSubtle: '#705841',
        success: '#166534', danger: '#991b1b', warning: '#92400e',
        bubbleUser: '#f2dac0', bubbleAi: '#fbf5ec', codeBg: '#251a10',
        gradient1: '#f0dec6', gradient2: '#f8f0e4', glow: 'rgba(234, 88, 12, 0.14)',
      }
    },
    {
      id: 'amber-glow', name: 'Amber Glow', group: 'Warm', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'amber', defaultBg: 'gradient',
      tokens: {
        bg: '#171108', bgElevated: '#21180b', surface: '#291f0f', surface2: '#382a15',
        border: '#4d3a1e', borderStrong: '#73572e', text: '#fff8ea', textMuted: '#d6c19e', textSubtle: '#baa27c',
        success: '#4ade80', danger: '#fca5a5', warning: '#fcd34d',
        bubbleUser: '#463214', bubbleAi: '#21190c', codeBg: '#100b04',
        gradient1: '#4f350f', gradient2: '#1a1106', glow: 'rgba(245, 158, 11, 0.28)',
      }
    },
    {
      id: 'rose-gold', name: 'Rose Gold', group: 'Warm', mode: 'light', tags: ['light', 'colorful'],
      defaultAccent: 'rose', defaultBg: 'gradient',
      tokens: {
        bg: '#faf1f0', bgElevated: '#fdf7f6', surface: '#fffcfb', surface2: '#f3e2e0',
        border: '#e2c5c1', borderStrong: '#b58a84', text: '#2f191a', textMuted: '#634143', textSubtle: '#755052',
        success: '#166534', danger: '#9f1239', warning: '#9a3412',
        bubbleUser: '#f6d8d4', bubbleAi: '#fcf4f3', codeBg: '#271516',
        gradient1: '#f5dcda', gradient2: '#faf1f0', glow: 'rgba(225, 29, 72, 0.14)',
      }
    },
    {
      id: 'cherry-blossom', name: 'Cherry Blossom', group: 'Warm', mode: 'light', tags: ['light', 'colorful'],
      defaultAccent: 'pink', defaultBg: 'gradient',
      tokens: {
        bg: '#fdf2f6', bgElevated: '#fef8fa', surface: '#ffffff', surface2: '#fae2ec',
        border: '#ecc4d5', borderStrong: '#bf809b', text: '#321623', textMuted: '#663c50', textSubtle: '#784c61',
        success: '#166534', danger: '#9f1239', warning: '#9a3412',
        bubbleUser: '#fbd5e6', bubbleAi: '#fef6fa', codeBg: '#29121d',
        gradient1: '#fce0ed', gradient2: '#fdf2f6', glow: 'rgba(236, 72, 153, 0.14)',
      }
    },
    {
      id: 'coral', name: 'Coral', group: 'Warm', mode: 'light', tags: ['light', 'colorful'],
      defaultAccent: 'red', defaultBg: 'gradient',
      tokens: {
        bg: '#fff4f0', bgElevated: '#fff9f7', surface: '#ffffff', surface2: '#fde5dc',
        border: '#f0c7b8', borderStrong: '#c48670', text: '#331912', textMuted: '#664136', textSubtle: '#785044',
        success: '#166534', danger: '#991b1b', warning: '#9a3412',
        bubbleUser: '#fcdad0', bubbleAi: '#fff8f5', codeBg: '#29130e',
        gradient1: '#fee3d8', gradient2: '#fff4f0', glow: 'rgba(239, 68, 68, 0.14)',
      }
    },

    // --- BOLD ---
    {
      id: 'neon-cyber', name: 'Neon Cyber', group: 'Bold', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'cyan', defaultBg: 'pattern',
      tokens: {
        bg: '#060714', bgElevated: '#0b0e24', surface: '#101430', surface2: '#171d42',
        border: '#253166', borderStrong: '#38bdf8', text: '#f0fdff', textMuted: '#a2c6e8', textSubtle: '#84aad1',
        success: '#34d399', danger: '#fb7185', warning: '#fde047',
        bubbleUser: '#122c4a', bubbleAi: '#0d1129', codeBg: '#04050e',
        gradient1: '#0e345c', gradient2: '#320d42', glow: 'rgba(6, 182, 212, 0.36)',
      }
    },
    {
      id: 'synthwave', name: 'Synthwave', group: 'Bold', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'magenta', defaultBg: 'gradient',
      tokens: {
        bg: '#140921', bgElevated: '#1d0d2e', surface: '#25123a', surface2: '#341950',
        border: '#4d2675', borderStrong: '#a21caf', text: '#fdf2ff', textMuted: '#d0aee0', textSubtle: '#b590c9',
        success: '#34d399', danger: '#fb7185', warning: '#fde047',
        bubbleUser: '#491b61', bubbleAi: '#1e0e30', codeBg: '#0d0517',
        gradient1: '#56155b', gradient2: '#19225c', glow: 'rgba(217, 70, 239, 0.36)',
      }
    },
    {
      id: 'aurora', name: 'Aurora', group: 'Bold', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'teal', defaultBg: 'gradient',
      tokens: {
        bg: '#07111a', bgElevated: '#0b1926', surface: '#102233', surface2: '#173047',
        border: '#234461', borderStrong: '#366894', text: '#f0fdfa', textMuted: '#a5cad4', textSubtle: '#87b0bd',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#123e45', bubbleAi: '#0c1c2b', codeBg: '#040a11',
        gradient1: '#0f4c45', gradient2: '#301d5c', glow: 'rgba(20, 184, 166, 0.34)',
      }
    },
    {
      id: 'galaxy', name: 'Galaxy', group: 'Bold', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'purple', defaultBg: 'particles',
      tokens: {
        bg: '#070614', bgElevated: '#0e0c24', surface: '#141130', surface2: '#1d1942',
        border: '#2e2961', borderStrong: '#4f46a1', text: '#f4f2ff', textMuted: '#b9b4e3', textSubtle: '#9993c9',
        success: '#34d399', danger: '#fb7185', warning: '#fbbf24',
        bubbleUser: '#2b205e', bubbleAi: '#100e26', codeBg: '#04030c',
        gradient1: '#2f1961', gradient2: '#091f45', glow: 'rgba(168, 85, 247, 0.34)',
      }
    },
    {
      id: 'volcano', name: 'Volcano', group: 'Bold', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'red', defaultBg: 'gradient',
      tokens: {
        bg: '#140808', bgElevated: '#1d0c0c', surface: '#261110', surface2: '#361816',
        border: '#4d2320', borderStrong: '#7a3731', text: '#fff1ef', textMuted: '#ddb2ab', textSubtle: '#c2928a',
        success: '#4ade80', danger: '#fda4af', warning: '#fbbf24',
        bubbleUser: '#4c1c17', bubbleAi: '#1f0e0d', codeBg: '#0c0404',
        gradient1: '#591612', gradient2: '#1e0b09', glow: 'rgba(239, 68, 68, 0.32)',
      }
    },

    // --- FUN & COZY ---
    {
      id: 'cotton-candy', name: 'Cotton Candy', group: 'Fun & Cozy', mode: 'light', tags: ['light', 'colorful'],
      defaultAccent: 'pink', defaultBg: 'gradient',
      tokens: {
        bg: '#f7f3ff', bgElevated: '#fbf9ff', surface: '#ffffff', surface2: '#efe6fb',
        border: '#d9c8f0', borderStrong: '#a78bca', text: '#261738', textMuted: '#56416e', textSubtle: '#685282',
        success: '#047857', danger: '#be123c', warning: '#a16207',
        bubbleUser: '#fce0f0', bubbleAi: '#f4f0ff', codeBg: '#1e132c',
        gradient1: '#fce1f2', gradient2: '#dff2ff', glow: 'rgba(236, 72, 153, 0.16)',
      }
    },
    {
      id: 'lavender-dream', name: 'Lavender Dream', group: 'Fun & Cozy', mode: 'light', tags: ['light', 'colorful'],
      defaultAccent: 'violet', defaultBg: 'gradient',
      tokens: {
        bg: '#f3f0fc', bgElevated: '#f9f7fe', surface: '#ffffff', surface2: '#e7e0f7',
        border: '#cfc3ea', borderStrong: '#9682c4', text: '#21183a', textMuted: '#4e4270', textSubtle: '#5e5182',
        success: '#047857', danger: '#b91c1c', warning: '#a16207',
        bubbleUser: '#e3dbfa', bubbleAi: '#f7f4fe', codeBg: '#1a142d',
        gradient1: '#e6defa', gradient2: '#f3f0fc', glow: 'rgba(124, 58, 237, 0.14)',
      }
    },
    {
      id: 'chocolate', name: 'Chocolate', group: 'Fun & Cozy', mode: 'dark', tags: ['dark'],
      defaultAccent: 'gold', defaultBg: 'none',
      tokens: {
        bg: '#17100c', bgElevated: '#211711', surface: '#291d16', surface2: '#37281e',
        border: '#4c382b', borderStrong: '#705442', text: '#faf1eb', textMuted: '#d1bcaf', textSubtle: '#b39b8d',
        success: '#4ade80', danger: '#fca5a5', warning: '#fcd34d',
        bubbleUser: '#442f20', bubbleAi: '#211812', codeBg: '#0f0a07',
        gradient1: '#3d281a', gradient2: '#17100c', glow: 'rgba(234, 179, 8, 0.22)',
      }
    },
    {
      id: 'coffee', name: 'Coffee', group: 'Fun & Cozy', mode: 'dark', tags: ['dark'],
      defaultAccent: 'amber', defaultBg: 'none',
      tokens: {
        bg: '#14110e', bgElevated: '#1d1914', surface: '#241f19', surface2: '#312a22',
        border: '#453b30', borderStrong: '#695b4a', text: '#f6f0e8', textMuted: '#c7bba9', textSubtle: '#a89c8b',
        success: '#4ade80', danger: '#fca5a5', warning: '#fbbf24',
        bubbleUser: '#3c3124', bubbleAi: '#1c1813', codeBg: '#0d0b09',
        gradient1: '#33291f', gradient2: '#14110e', glow: 'rgba(245, 158, 11, 0.2)',
      }
    },
    {
      id: 'mono-terminal', name: 'Mono Terminal', group: 'Fun & Cozy', mode: 'dark', tags: ['dark', 'minimal'],
      defaultAccent: 'emerald', defaultBg: 'pattern',
      tokens: {
        bg: '#020804', bgElevated: '#041008', surface: '#06160b', surface2: '#0b2413',
        border: '#144223', borderStrong: '#22c55e', text: '#d1fae5', textMuted: '#86efac', textSubtle: '#58cf85',
        success: '#4ade80', danger: '#f87171', warning: '#fde047',
        bubbleUser: '#092412', bubbleAi: '#041108', codeBg: '#010502',
        gradient1: '#052410', gradient2: '#020804', glow: 'rgba(34, 197, 94, 0.28)',
      }
    },
    {
      id: 'sakura-night', name: 'Sakura Night', group: 'Fun & Cozy', mode: 'dark', tags: ['dark', 'colorful'],
      defaultAccent: 'pink', defaultBg: 'particles',
      tokens: {
        bg: '#160d18', bgElevated: '#1f1322', surface: '#28192c', surface2: '#37233c',
        border: '#4d3154', borderStrong: '#7a4e85', text: '#fdf2fb', textMuted: '#d4b3cf', textSubtle: '#b592b0',
        success: '#4ade80', danger: '#fda4af', warning: '#fcd34d',
        bubbleUser: '#492441', bubbleAi: '#211424', codeBg: '#0e0810',
        gradient1: '#4d1f42', gradient2: '#1d1230', glow: 'rgba(236, 72, 153, 0.28)',
      }
    },
  ];

  const DEFAULT_PREFS = {
    theme: 'spider-green',
    mode: 'dark',           // 'dark' | 'light' | 'system'
    accent: 'emerald',      // swatch id or 'custom'
    customAccent: '#22c55e',
    plainMode: false,
    backgroundStyle: 'spider', // 'none' | 'gradient' | 'pattern' | 'spider' | 'particles'
    backgroundIntensity: 45,
    fontSize: 'md',         // 'sm' | 'md' | 'lg' | 'xl'
    density: 'comfortable', // 'compact' | 'comfortable' | 'spacious'
    radius: 'round',        // 'sharp' | 'medium' | 'round' | 'pill'
    bubbleStyle: 'bubbles', // 'bubbles' | 'flat' | 'outlined'
    fontFamily: 'sans',     // 'system' | 'sans' | 'serif' | 'rounded' | 'mono'
    voiceAvatar: 'spider',  // 10 options
    voiceBg: 'theme',       // 'theme' | 'gradient' | 'solid' | 'particles' | 'blur'
    voiceAccentMode: 'follow', // 'follow' | 'per-voice' | 'custom'
    voiceCustomAccent: '#22c55e',
    voiceAvatarManual: false,
  };

  let currentPrefs = { ...DEFAULT_PREFS };
  let serverSyncTimer = null;
  let isAuthenticatedUser = false;
  let particleRafId = null;

  // --- Color Math & WCAG Contrast Helpers ---
  function hexToRgb(hex) {
    const clean = (hex || '#22c55e').replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (isNaN(n)) return [34, 197, 94];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const cl = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${cl(r)}${cl(g)}${cl(b)}`;
  }
  function mixHex(a, b, t) {
    const [r1, g1, b1] = hexToRgb(a);
    const [r2, g2, b2] = hexToRgb(b);
    return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
  }
  function relLum(hex) {
    const [r, g, b] = hexToRgb(hex).map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrastRatio(hexA, hexB) {
    const l1 = relLum(hexA);
    const l2 = relLum(hexB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function pickReadableOn(hex) {
    const darkInk = '#07110b';
    const whiteInk = '#ffffff';
    return contrastRatio(hex, darkInk) >= contrastRatio(hex, whiteInk) ? darkInk : whiteInk;
  }
  function ensureAccentTextOn(accentHex, bgHex, isLightTheme) {
    if (contrastRatio(accentHex, bgHex) >= 4.5) return accentHex;
    const target = isLightTheme ? '#0f172a' : '#ffffff';
    let candidate = accentHex;
    for (let i = 1; i <= 14; i++) {
      candidate = mixHex(accentHex, target, i * 0.06);
      if (contrastRatio(candidate, bgHex) >= 4.6) return candidate;
    }
    return candidate;
  }

  function findTheme(id) {
    return THEMES.find(t => t.id === id) || THEMES.find(t => t.id === 'spider-green');
  }
  function getAccentHex(prefs) {
    if (prefs.accent === 'custom' && /^#[0-9a-fA-F]{6}$/.test(prefs.customAccent || '')) {
      return prefs.customAccent;
    }
    const sw = ACCENTS.find(a => a.id === prefs.accent);
    return sw ? sw.hex : '#22c55e';
  }
  function resolveEffectiveTheme(prefs) {
    let base = findTheme(prefs.theme);
    if (prefs.mode === 'system') {
      const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (sysDark && base.mode === 'light') base = findTheme('clean-dark');
      if (!sysDark && base.mode === 'dark') base = findTheme('clean-light');
    } else if (prefs.mode === 'light' && base.mode === 'dark') {
      base = findTheme('clean-light');
    } else if (prefs.mode === 'dark' && base.mode === 'light') {
      base = findTheme('spider-green');
    }
    return base;
  }

  // --- Low-power Ambient Particle Canvas ---
  function updateParticlesCanvas(prefs, accentHex, isPlain) {
    let canvas = document.getElementById('goldsea-particles-canvas');
    const shouldShow = !isPlain && prefs.backgroundStyle === 'particles' && (prefs.backgroundIntensity || 0) > 0;
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!shouldShow || prefersReduced) {
      if (particleRafId) { cancelAnimationFrame(particleRafId); particleRafId = null; }
      if (canvas) canvas.classList.add('hidden');
      return;
    }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'goldsea-particles-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';
      document.body.prepend(canvas);
    }
    canvas.classList.remove('hidden');
    const alpha = Math.max(0.08, Math.min(0.65, (prefs.backgroundIntensity / 100) * 0.55));
    canvas.style.opacity = String(alpha.toFixed(2));
    const ctx = canvas.getContext('2d');
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    if (!canvas._bound) {
      canvas._bound = true;
      window.addEventListener('resize', resize);
    }
    const [r, g, b] = hexToRgb(accentHex);
    const count = Math.min(28, Math.max(12, Math.floor((window.innerWidth * window.innerHeight) / 48000)));
    const dots = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      rad: 1.2 + Math.random() * 2.2,
    }));
    if (particleRafId) cancelAnimationFrame(particleRafId);
    const step = () => {
      if (canvas.classList.contains('hidden')) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      for (const d of dots) {
        d.x += d.vx; d.y += d.vy;
        if (d.x < 0) d.x = canvas.width;
        if (d.x > canvas.width) d.x = 0;
        if (d.y < 0) d.y = canvas.height;
        if (d.y > canvas.height) d.y = 0;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.rad, 0, Math.PI * 2);
        ctx.fill();
      }
      particleRafId = requestAnimationFrame(step);
    };
    particleRafId = requestAnimationFrame(step);
  }

  // --- Dynamic <meta name="theme-color"> & PWA Manifest ---
  function updateMetaAndManifest(bgHex, surfaceHex, mode) {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = bgHex;

    let statusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusMeta) {
      statusMeta.content = mode === 'light' ? 'default' : 'black-translucent';
    }

    try {
      const mLink = document.querySelector('link[rel="manifest"]');
      if (mLink && !mLink._origHref) mLink._origHref = mLink.href;
      const manifestData = {
        name: 'GoldSea AI',
        short_name: 'GoldSea',
        start_url: '/',
        display: 'standalone',
        background_color: bgHex,
        theme_color: surfaceHex,
        icons: [
          { src: '/static/images/spider-avatar.png', sizes: '192x192', type: 'image/png' },
          { src: '/static/images/spider-avatar.png', sizes: '512x512', type: 'image/png' },
        ],
      };
      const blob = new Blob([JSON.stringify(manifestData)], { type: 'application/manifest+json' });
      const blobUrl = URL.createObjectURL(blob);
      if (mLink) {
        if (mLink._blobUrl) URL.revokeObjectURL(mLink._blobUrl);
        mLink._blobUrl = blobUrl;
        mLink.href = blobUrl;
      }
    } catch (_) {}
  }

  // --- Core Apply Function ---
  function applyPreferences(prefsInput, { transition = false } = {}) {
    const prefs = { ...DEFAULT_PREFS, ...(prefsInput || {}) };
    currentPrefs = prefs;
    const root = document.documentElement;
    const theme = resolveEffectiveTheme(prefs);
    const t = theme.tokens;
    const isLight = theme.mode === 'light';
    const isPlain = Boolean(prefs.plainMode);
    const accentHex = getAccentHex(prefs);
    const [ar, ag, ab] = hexToRgb(accentHex);
    const accentContrast = pickReadableOn(accentHex);
    const accentHover = mixHex(accentHex, isLight ? '#000000' : '#ffffff', 0.14);
    const accentSoft = `rgba(${ar}, ${ag}, ${ab}, ${isLight ? '0.12' : '0.16'})`;
    const accentBorder = `rgba(${ar}, ${ag}, ${ab}, ${isLight ? '0.32' : '0.36'})`;
    const accentText = ensureAccentTextOn(accentHex, t.bg, isLight);
    const accentTextSoft = ensureAccentTextOn(mixHex(accentHex, isLight ? '#000000' : '#ffffff', 0.25), t.bg, isLight);

    if (transition && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      root.classList.add('theme-switching');
      setTimeout(() => root.classList.remove('theme-switching'), 260);
    }

    root.setAttribute('data-theme', theme.id);
    root.setAttribute('data-mode', theme.mode);
    root.setAttribute('data-plain', isPlain ? 'true' : 'false');
    root.setAttribute('data-bg-style', isPlain ? 'none' : prefs.backgroundStyle);
    root.setAttribute('data-font-size', prefs.fontSize);
    root.setAttribute('data-density', prefs.density);
    root.setAttribute('data-radius', prefs.radius);
    root.setAttribute('data-bubbles', prefs.bubbleStyle);
    root.setAttribute('data-font', prefs.fontFamily);
    root.classList.toggle('dark', !isLight);
    root.classList.toggle('light', isLight);

    const setRgb = (name, hex) => {
      const [r, g, b] = hexToRgb(hex);
      root.style.setProperty(`--${name}-rgb`, `${r} ${g} ${b}`);
    };

    // Semantic CSS Tokens
    const vars = {
      '--bg': t.bg,
      '--bg-elevated': t.bgElevated,
      '--surface': t.surface,
      '--surface-2': t.surface2,
      '--border': t.border,
      '--border-strong': t.borderStrong,
      '--text': t.text,
      '--text-muted': t.textMuted,
      '--text-subtle': t.textSubtle,
      '--accent': accentHex,
      '--accent-hover': accentHover,
      '--accent-contrast': accentContrast,
      '--accent-soft': accentSoft,
      '--accent-border': accentBorder,
      '--accent-text': accentText,
      '--accent-text-soft': accentTextSoft,
      '--success': t.success,
      '--danger': t.danger,
      '--warning': t.warning,
      '--bubble-user': isPlain ? t.surface2 : t.bubbleUser,
      '--bubble-ai': isPlain ? t.surface : t.bubbleAi,
      '--code-bg': t.codeBg,
      '--gradient-1': isPlain ? t.bg : t.gradient1,
      '--gradient-2': isPlain ? t.bg : t.gradient2,
      '--glow': isPlain ? 'transparent' : `rgba(${ar}, ${ag}, ${ab}, 0.28)`,
      '--bg-intensity': String(((prefs.backgroundIntensity ?? 45) / 100).toFixed(2)),

      // Legacy alias compatibility so zero old CSS breaks
      '--bg-primary': t.bg,
      '--bg-surface': t.bgElevated,
      '--bg-card': t.surface,
      '--bg-hover': t.surface2,
      '--text-main': t.text,
      '--text-secondary': t.textMuted,
      '--border-color': t.border,
      '--border-subtle': isLight ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.08)',
      '--spider-300': accentTextSoft,
      '--spider-400': accentText,
      '--spider-500': accentHex,
      '--spider-600': accentHover,
      '--spider-emerald': accentHex,
      '--spider-teal': mixHex(accentHex, '#14b8a6', 0.45),
      '--shadow-sm': isPlain ? 'none' : (isLight ? '0 1px 4px rgba(15,23,42,0.08)' : '0 2px 8px rgba(0,0,0,0.28)'),
      '--shadow-md': isPlain ? 'none' : (isLight ? '0 6px 20px rgba(15,23,42,0.1)' : '0 8px 24px rgba(0,0,0,0.38)'),
      '--shadow-lg': isPlain ? '0 2px 6px rgba(0,0,0,0.12)' : (isLight ? '0 14px 36px rgba(15,23,42,0.14)' : '0 16px 48px rgba(0,0,0,0.55)'),
    };
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

    // RGB triplets for Tailwind opacity utilities (e.g. bg-spider-500/15, bg-dark-900/80)
    setRgb('bg', t.bg);
    setRgb('bg-elevated', t.bgElevated);
    setRgb('surface', t.surface);
    setRgb('surface-2', t.surface2);
    setRgb('accent', accentHex);
    setRgb('accent-text', accentText);
    setRgb('accent-hover', accentHover);
    setRgb('text', t.text);
    setRgb('text-muted', t.textMuted);

    // Radii scale
    const radiiMap = {
      sharp:  { sm: '4px', md: '6px', lg: '8px', xl: '10px', bubble: '8px' },
      medium: { sm: '8px', md: '10px', lg: '14px', xl: '16px', bubble: '14px' },
      round:  { sm: '10px', md: '14px', lg: '18px', xl: '24px', bubble: '18px' },
      pill:   { sm: '14px', md: '20px', lg: '26px', xl: '30px', bubble: '22px' },
    }[prefs.radius] || { sm: '10px', md: '14px', lg: '18px', xl: '24px', bubble: '18px' };
    root.style.setProperty('--radius-sm', radiiMap.sm);
    root.style.setProperty('--radius-md', radiiMap.md);
    root.style.setProperty('--radius-lg', radiiMap.lg);
    root.style.setProperty('--radius-xl', radiiMap.xl);
    root.style.setProperty('--radius-bubble', radiiMap.bubble);

    // Font family with Tamil & Devanagari fallbacks ALWAYS included
    const indicFallback = "'Noto Sans Tamil', 'Noto Sans Devanagari'";
    const fontMap = {
      system:  `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, ${indicFallback}, sans-serif`,
      sans:    `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, ${indicFallback}, sans-serif`,
      serif:   `Georgia, 'Cambria', 'Times New Roman', ${indicFallback}, serif`,
      rounded: `'Nunito', 'Plus Jakarta Sans', -apple-system, ${indicFallback}, sans-serif`,
      mono:    `'JetBrains Mono', ui-monospace, SFMono-Regular, ${indicFallback}, monospace`,
    };
    root.style.setProperty('--font-sans', fontMap[prefs.fontFamily] || fontMap.sans);

    // Voice screen accent override
    if (prefs.voiceAccentMode === 'custom' && /^#[0-9a-fA-F]{6}$/.test(prefs.voiceCustomAccent || '')) {
      const vc = prefs.voiceCustomAccent;
      const [vr, vg, vb] = hexToRgb(vc);
      root.style.setProperty('--voice-accent', vc);
      root.style.setProperty('--voice-accent-soft', `rgba(${vr}, ${vg}, ${vb}, 0.25)`);
    } else if (prefs.voiceAccentMode !== 'per-voice') {
      root.style.setProperty('--voice-accent', accentHex);
      root.style.setProperty('--voice-accent-soft', accentSoft);
    }

    // Update meta & dynamic manifest
    updateMetaAndManifest(t.bg, t.bgElevated, theme.mode);

    // Low-power particles
    if (document.body) {
      updateParticlesCanvas(prefs, accentHex, isPlain);
    }

    // Notify listeners (Voice screen, Appearance UI preview)
    window.dispatchEvent(new CustomEvent('goldsea:appearance-changed', {
      detail: { prefs: { ...prefs }, theme, accentHex, accentContrast, accentText, isLight, isPlain }
    }));
  }

  function saveLocal(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)goldsea_csrf=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  function scheduleServerSave(prefs) {
    if (!isAuthenticatedUser) return;
    if (serverSyncTimer) clearTimeout(serverSyncTimer);
    serverSyncTimer = setTimeout(async () => {
      try {
        const csrf = getCsrfToken();
        await fetch('/api/appearance/settings', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
          body: JSON.stringify(prefs),
        });
      } catch (_) {}
    }, 350);
  }

  function updatePreferences(patch, opts = {}) {
    const next = { ...currentPrefs, ...(patch || {}) };

    // When picking a new theme directly, apply its mode & suggested accent/bg unless caller overrides
    if (patch.theme && !patch.mode) {
      const th = findTheme(patch.theme);
      if (th) {
        next.mode = th.mode;
        if (!patch.accent && th.defaultAccent) next.accent = th.defaultAccent;
        if (!patch.backgroundStyle && th.defaultBg) next.backgroundStyle = th.defaultBg;
      }
    }

    // Plain mode automatically picks Plain Orb unless user already explicitly overrode it
    if (patch.plainMode === true && !currentPrefs.voiceAvatarManual && !patch.voiceAvatar) {
      next.voiceAvatar = 'orb';
    }
    if (patch.voiceAvatar) {
      next.voiceAvatarManual = true;
    }

    saveLocal(next);
    applyPreferences(next, { transition: opts.transition !== false });
    if (opts.sync !== false) scheduleServerSave(next);
    return next;
  }

  async function resetToDefault() {
    const next = { ...DEFAULT_PREFS };
    saveLocal(next);
    applyPreferences(next, { transition: true });
    if (isAuthenticatedUser) {
      try {
        const csrf = getCsrfToken();
        await fetch('/api/appearance/settings', {
          method: 'DELETE',
          credentials: 'include',
          headers: csrf ? { 'X-CSRF-Token': csrf } : {},
        });
      } catch (_) {}
    }
    return next;
  }

  function randomize() {
    const th = THEMES[Math.floor(Math.random() * THEMES.length)];
    const ac = ACCENTS[Math.floor(Math.random() * ACCENTS.length)];
    const avatars = ['spider', 'orb', 'waveform', 'ring', 'blob', 'robot', 'cat', 'bear', 'cloud', 'planet'];
    const av = avatars[Math.floor(Math.random() * avatars.length)];
    const bgs = ['none', 'gradient', 'pattern', 'particles'];
    const bg = bgs[Math.floor(Math.random() * bgs.length)];
    return updatePreferences({
      theme: th.id,
      mode: th.mode,
      accent: ac.id,
      plainMode: false,
      backgroundStyle: bg,
      voiceAvatar: av,
      voiceAvatarManual: true,
    });
  }

  // Safe Guest <-> Account Merge when user logs in
  async function syncWithAccount(isRealUser) {
    isAuthenticatedUser = Boolean(isRealUser);
    if (!isAuthenticatedUser) return;
    try {
      const res = await fetch('/api/appearance/settings', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.exists && data.settings && Object.keys(data.settings).length > 0) {
        // Account settings WIN and sync down to this device
        const merged = { ...DEFAULT_PREFS, ...data.settings };
        saveLocal(merged);
        applyPreferences(merged, { transition: false });
      } else {
        // Account has no saved settings yet — upload guest settings if customized
        const local = loadLocal();
        if (local && Object.keys(local).length > 0) {
          const csrf = getCsrfToken();
          await fetch('/api/appearance/settings', {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
            body: JSON.stringify({ ...DEFAULT_PREFS, ...local }),
          });
        }
      }
    } catch (_) {}
  }

  // React to system light/dark changes live when mode === 'system'
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (currentPrefs.mode === 'system') {
        applyPreferences(currentPrefs, { transition: true });
      }
    });
  }

  // Hydrate immediately
  const initialLocal = loadLocal();
  applyPreferences(initialLocal || DEFAULT_PREFS, { transition: false });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      applyPreferences(currentPrefs, { transition: false });
    });
  }

  window.GoldSeaThemes = {
    STORAGE_KEY,
    DEFAULT_PREFS,
    ACCENTS,
    THEMES,
    getPrefs: () => ({ ...currentPrefs }),
    getTheme: (id) => findTheme(id || currentPrefs.theme),
    getEffectiveTheme: () => resolveEffectiveTheme(currentPrefs),
    getAccentHex: () => getAccentHex(currentPrefs),
    contrastRatio,
    pickReadableOn,
    apply: applyPreferences,
    update: updatePreferences,
    reset: resetToDefault,
    randomize,
    syncWithAccount,
    setAuthenticated: (flag) => { isAuthenticatedUser = Boolean(flag); },
  };
})();
