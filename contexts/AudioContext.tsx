import React, { createContext, useContext, useState, useEffect } from 'react';
import { Audio } from 'expo-av';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AudioContextType {
  soundEnabled: boolean;
  toggleSound: () => void;
  playCoinSound: () => void;
  playStickerSound: () => void;
  playSuccessSound: () => void;
  playClickSound: () => void;
}

const AudioContext = createContext<AudioContextType | undefined>(undefined);

// Sound effect URLs
const SOUNDS = {
  coin: 'https://assets.mixkit.co/active_storage/sfx/2000/2000-preview.mp3',
  sticker: 'https://assets.mixkit.co/active_storage/sfx/2019/2019-preview.mp3',
  success: 'https://assets.mixkit.co/active_storage/sfx/2018/2018-preview.mp3',
  click: 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3',
};

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    initializeAudio();
  }, []);

  const initializeAudio = async () => {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
      });
      
      const soundSetting = await AsyncStorage.getItem('sound_enabled');
      if (soundSetting !== null) setSoundEnabled(soundSetting === 'true');
      
      setIsReady(true);
    } catch (error) {
      console.log('Audio init error:', error);
      setIsReady(true);
    }
  };

  const toggleSound = async () => {
    const newValue = !soundEnabled;
    setSoundEnabled(newValue);
    try {
      await AsyncStorage.setItem('sound_enabled', newValue.toString());
    } catch (error) {
      console.log('Error saving sound setting:', error);
    }
  };

  const playSound = async (soundUrl: string) => {
    if (!soundEnabled || !isReady) return;
    
    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: soundUrl },
        { shouldPlay: true, volume: 0.7 }
      );
      
      sound.setOnPlaybackStatusUpdate(async (status) => {
        if (status.isLoaded && status.didJustFinish) {
          await sound.unloadAsync();
        }
      });
    } catch (error) {
      console.log('Error playing sound:', error);
    }
  };

  const playCoinSound = () => playSound(SOUNDS.coin);
  const playStickerSound = () => playSound(SOUNDS.sticker);
  const playSuccessSound = () => playSound(SOUNDS.success);
  const playClickSound = () => playSound(SOUNDS.click);

  return (
    <AudioContext.Provider
      value={{
        soundEnabled,
        toggleSound,
        playCoinSound,
        playStickerSound,
        playSuccessSound,
        playClickSound,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
};

export const useAudio = () => {
  const context = useContext(AudioContext);
  if (context === undefined) {
    return {
      soundEnabled: false,
      toggleSound: () => {},
      playCoinSound: () => {},
      playStickerSound: () => {},
      playSuccessSound: () => {},
      playClickSound: () => {},
    };
  }
  return context;
};
