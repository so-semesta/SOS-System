import { collection, doc, getDocs, setDoc, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Achievement, CurationColor, MedalType } from '../types';
import { removeUndefined } from '../lib/utils';

export const ACHIEVEMENT_POINTS_MATRIX: Record<CurationColor, Record<MedalType, number>> = {
  [CurationColor.GOLD]: {
    [MedalType.GOLD]: 150,
    [MedalType.SILVER]: 115,
    [MedalType.BRONZE]: 85,
    [MedalType.FINALS]: 40,
    [MedalType.PARTICIPANT]: 10,
  },
  [CurationColor.GREEN]: {
    [MedalType.GOLD]: 80,
    [MedalType.SILVER]: 60,
    [MedalType.BRONZE]: 45,
    [MedalType.FINALS]: 20,
    [MedalType.PARTICIPANT]: 5,
  },
  [CurationColor.YELLOW]: {
    [MedalType.GOLD]: 70,
    [MedalType.SILVER]: 55,
    [MedalType.BRONZE]: 40,
    [MedalType.FINALS]: 15,
    [MedalType.PARTICIPANT]: 4,
  },
  [CurationColor.ORANGE]: {
    [MedalType.GOLD]: 45,
    [MedalType.SILVER]: 35,
    [MedalType.BRONZE]: 25,
    [MedalType.FINALS]: 10,
    [MedalType.PARTICIPANT]: 2,
  },
  [CurationColor.RED]: {
    [MedalType.GOLD]: 0,
    [MedalType.SILVER]: 0,
    [MedalType.BRONZE]: 0,
    [MedalType.FINALS]: 0,
    [MedalType.PARTICIPANT]: 0,
  },
};

export const calculateAchievementPoints = (curationColor: CurationColor | undefined, medalType: MedalType): number => {
  const colorToUse = curationColor || CurationColor.GREEN;
  const row = ACHIEVEMENT_POINTS_MATRIX[colorToUse];
  if (!row) return 0;
  return row[medalType] ?? 0;
};

export const addAchievement = async (data: Omit<Achievement, 'id'>) => {
  const id = `ach_${Date.now()}`;
  await setDoc(doc(db, 'achievements', id), removeUndefined({ ...data, id }));
  return id;
};

export const getAllAchievements = async (): Promise<Achievement[]> => {
  const q = query(collection(db, 'achievements'));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Achievement);
};

export const getStudentAchievements = async (studentId: string): Promise<Achievement[]> => {
  const q = query(collection(db, 'achievements'), where('studentId', '==', studentId));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Achievement);
};
