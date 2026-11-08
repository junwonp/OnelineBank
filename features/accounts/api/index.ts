import { getAuth } from '@react-native-firebase/auth';
import {
  addDoc,
  collection,
  getDocs,
  getFirestore,
  query,
  where,
} from '@react-native-firebase/firestore';
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from '@tanstack/react-query';
import type { QueryDocumentSnapshot } from '@react-native-firebase/firestore';

import { accountKeys, upsertAccount } from './cache';
import { createAccountsClient } from './client';
import { accountsConfig } from './config';
import { createRemoteAccounts } from './remote';

export { accountKeys } from './cache';

export interface Account {
  account: string;
  bank: string;
  id: string;
  name: string;
  uid: string;
}

const accountClient = createAccountsClient(accountsConfig, () => getAuth().currentUser?.uid, {
  firebase: {
    list: async (uid) => {
      const db = getFirestore();
      const q = query(collection(db, 'accounts'), where('uid', '==', uid));
      const snapshot = await getDocs(q);

      // orderBy excluded documents without a name; the shared client already sorts the list.
      return snapshot.docs
        .filter((doc) => doc.get('name') !== undefined)
        .map((doc: QueryDocumentSnapshot) => ({ ...doc.data(), id: doc.id }) as Account);
    },
    create: async (uid, input) => {
      const ref = await addDoc(collection(getFirestore(), 'accounts'), { ...input, uid });
      return { ...input, uid, id: ref.id };
    },
  },
  remote: createRemoteAccounts(accountsConfig.apiUrl, fetch),
});

export const useAccounts = (): UseQueryResult<Account[], Error> =>
  useQuery({
    queryKey: accountKeys.all,
    queryFn: ({ signal }) => accountClient.list(signal),
  });

export const prefetchAccounts = async (queryClient: QueryClient) =>
  queryClient.prefetchQuery({
    queryKey: accountKeys.all,
    queryFn: ({ signal }) => accountClient.list(signal),
  });

export const useCreateAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: accountClient.create,
    onSuccess: (data) => {
      queryClient.setQueryData<Account[] | null>(accountKeys.all, (oldData) =>
        upsertAccount(oldData, data),
      );
    },
  });
};
