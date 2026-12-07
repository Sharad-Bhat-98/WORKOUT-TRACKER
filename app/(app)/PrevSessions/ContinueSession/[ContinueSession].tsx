import { useAppForm } from '@/components/HookForm';
import LineChart from '@/components/LineChart';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Text } from '@/components/ui/text';
import useContinueSessionStore from '@/store/ContinueSession';
import {
  getExerciseSessionDetailsType,
  getPrevSetDetailsType,
  handleNextExerciseType,
  prevSessionRepsDetailsType,
} from '@/types/types';
import { useMutation, UseMutationResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import * as Crypto from 'expo-crypto';
import { Skeleton } from '@/components/ui/skeleton';
import useDatabase from '@/hooks/useDatabase';
import dayjs from 'dayjs';
import { convertToDate } from '@/lib/utils';

type submitArgs = {
  reps: number;
  weight: number;
  set: number;
};

export default function ContinueSession() {
  const { ContinueSession: exerciseId } = useLocalSearchParams<{ ContinueSession: string }>();
  const router = useRouter();
  const workoutId = useContinueSessionStore((s) => s.workoutId);
  const prevSessions = useContinueSessionStore((s) => s.prevSessions);
  const prevSession = prevSessions?.[0] ?? '';
  const sessionId = useContinueSessionStore((s) => s.sessionId);
  const exersiseList = useContinueSessionStore((s) => s.exerciseList);
  const currentIndex = useContinueSessionStore((s) => s.index);
  const setNextExercise = useContinueSessionStore((s) => s.setNextExercise);
  const reset = useContinueSessionStore((s) => s.reset);
  const { executeQuery, executeInsertUpdateOneTransaction } = useDatabase();

  const queryClient = useQueryClient();
  const isLast = exersiseList.length - 1 === currentIndex;
  const pageDetails = useQuery({
    enabled: Boolean(exerciseId && workoutId),
    queryKey: ['getExerciseSessionDetails', workoutId, exerciseId],
    queryFn: async () => {
      const res = await executeQuery<getExerciseSessionDetailsType>('getExerciseSessionDetails', {
        $ExerciseId: exerciseId,
        $WorkoutId: workoutId,
      });

      if (res.length > 0) return res[0];
      else throw new Error('Result is Empty');
    },
  });
  const targetSets = setCount(pageDetails.data?.TargetSets);

  const prevSessionRepsDetails = useQuery({
    queryKey: ['getPrevSessionExerciseDetails', prevSession, exerciseId],
    enabled: Boolean(prevSession && exerciseId),
    queryFn: async () =>
      await executeQuery<prevSessionRepsDetailsType>('getPrevSessionExerciseDetails', {
        $PrevSession: prevSession,
        $ExerciseId: exerciseId,
      }),
  });

  const currSessionRepsDetails = useQuery({
    queryKey: ['getPrevSessionExerciseDetails', sessionId, exerciseId],
    enabled: Boolean(sessionId && exerciseId),
    queryFn: async () =>
      await executeQuery<prevSessionRepsDetailsType>('getPrevSessionExerciseDetails', {
        $PrevSession: sessionId,
        $ExerciseId: exerciseId,
      }),
  });

  const graphData = useQuery({
    queryKey: ['getPrevSetDetails', ...prevSessions, exerciseId],
    enabled: Boolean(exerciseId && prevSession),
    queryFn: async () => {
      const res = await executeQuery<getPrevSetDetailsType>('getPrevSetDetails', {
        $SessionIds: JSON.stringify(prevSessions),
        $ExerciseId: exerciseId,
      });
      return res.map((e) => ({ ...e, logged_at: convertToDate(e.logged_at) }));
    },
  });

  const handleNextExercise = useMutation({
    mutationFn: async (sets: submitArgs[]) => {
      const queryData: handleNextExerciseType[] = sets.map((e) => {
        const id = Crypto.randomUUID();
        return {
          sql: 'insertSetLog',
          args: {
            $id: id,
            $SessionId: sessionId,
            $ExerciseId: exerciseId,
            $SetNo: e.set,
            $Reps: e.reps,
            $Weight: e.weight,
          },
        };
      });
      if (isLast)
        queryData.push({
          sql: 'updateSessionEndTime',
          args: { $SessionId: sessionId, $endedAt: dayjs().toISOString() },
        });
      return await executeInsertUpdateOneTransaction(queryData);
    },
    onSuccess: () => {
      if (isLast) {
        reset();
        queryClient.invalidateQueries({ queryKey: ['getPrevSessions'] });
        router.replace('/PrevSessions');
      } else {
        const nextExercise = setNextExercise();
        router.replace(`/PrevSessions/ContinueSession/${nextExercise}`);
      }
    },
    onError: () => {
      toast.error('Failed To Update Exercise');
    },
  });

  if (!exerciseId || !workoutId || !sessionId) {
    return (
      <SafeAreaView>
        <Text>Some of the ids are empty please click on continue session again</Text>
      </SafeAreaView>
    );
  }
  if (pageDetails.isLoading || prevSessionRepsDetails.isLoading || currSessionRepsDetails.isLoading)
    return <SkeletonComp />;

  if (pageDetails.isError || currSessionRepsDetails.isError) {
    return (
      <SafeAreaView>
        <Text>Failed To Fetch Data</Text>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView className="flex-1">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8">
        <View className="mt-6 flex-row items-center gap-4">
          <View className="overflow-hidden rounded-md bg-primary">
            <Image
              source={{ uri: `data:image/png;base64,${pageDetails.data?.ImageData ?? ''}` }}
              resizeMode="cover"
              style={{ width: 100, height: 100 }}
            />
          </View>
          <View className="flex-1 gap-3">
            <View>
              <Text variant="muted">Workout</Text>
              <Text className="text-sm">{pageDetails.data?.WorkoutName ?? ''}</Text>
            </View>
            <View>
              <Text variant="muted">Exercise</Text>
              <Text className="text-sm">{pageDetails.data?.ExerciseName ?? ''}</Text>
            </View>
          </View>
        </View>
        <Card>
          <CardContent>
            {targetSets > 0 ? (
              <SetLogForm
                key={`${String(exerciseId)}-${targetSets}`}
                targetSets={targetSets}
                prevSessionRepsDetails={prevSessionRepsDetails.data ?? []}
                currSessionRepsDetails={currSessionRepsDetails.data ?? []}
                handleNextExercise={handleNextExercise}
                isLast={isLast}
              />
            ) : (
              <Text variant="muted">No sets for this exercise</Text>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            {graphData.isError ? (
              <Text>Failed To Fetch Data</Text>
            ) : graphData.data === undefined || graphData.data?.length === 0 ? (
              <Text className="text-center">NO DATA</Text>
            ) : (
              <LineChart
                data={graphData.data ?? []}
                xKey="logged_at"
                yKeys={['est_1rm']}
                className="h-60"
              />
            )}
          </CardContent>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function setCount(targetSets: string | number | null | undefined) {
  const count = Number(targetSets);
  if (!Number.isInteger(count) || count < 1) return 0;
  return count;
}

function SetLogForm({
  targetSets,
  prevSessionRepsDetails,
  currSessionRepsDetails,
  handleNextExercise,
  isLast,
}: {
  targetSets: number;
  prevSessionRepsDetails: prevSessionRepsDetailsType[];
  currSessionRepsDetails: prevSessionRepsDetailsType[];
  handleNextExercise: UseMutationResult<void, Error, submitArgs[], unknown>;
  isLast: boolean;
}) {
  const isSetLogged = (setNo: number) => currSessionRepsDetails.some((e) => e.set_no === setNo);

  const [checked, setChecked] = useState<Record<number, boolean>>(() => {
    const value: Record<number, boolean> = {};
    for (let index = 0; index < targetSets; index++) value[index] = isSetLogged(index + 1);
    return value;
  });
  const form = useAppForm({
    defaultValues: {
      sets: Array.from({ length: targetSets }, (_, i) => {
        const prevDetails = prevSessionRepsDetails.find((e) => e.set_no === i + 1);
        const currentDetails = currSessionRepsDetails.find((e) => e.set_no === i + 1);
        const currWeight = currentDetails?.weight;
        const currReps = currentDetails?.reps;
        const weight = (currWeight !== undefined ? currWeight : prevDetails?.weight) ?? '0';
        const reps = (currReps !== undefined ? currReps : prevDetails?.reps) ?? '0';
        return {
          weight: String(weight),
          reps: String(reps),
        };
      }),
    },
    onSubmit: async ({ value }) => {
      const sets: submitArgs[] = [];
      value.sets.forEach((e, idx) => {
        if (checked?.[idx] && !isSetLogged(idx + 1)) {
          const repsParsed = +e.reps;
          const weightParsed = +e.weight;
          sets.push({
            reps: isNaN(repsParsed) ? 0 : repsParsed,
            weight: isNaN(weightParsed) ? 0 : weightParsed,
            set: idx + 1,
          });
        }
      });
      return await handleNextExercise.mutateAsync(sets);
    },
  });

  useEffect(() => {
    const value: Record<number, boolean> = {};
    for (let index = 0; index < targetSets; index++) value[index] = isSetLogged(index + 1);
    setChecked(value);
  }, [targetSets, currSessionRepsDetails]);

  const handleButtonPress = (type: 'add' | 'sub', name: `sets[${number}].reps`, index: number) => {
    let current = parseInt(form.getFieldValue(name)) ?? 0;
    current = isNaN(current) ? 0 : current;

    if (!checked[index] && current >= 0) setChecked((s) => ({ ...s, [index]: !s[index] }));
    const next = type === 'add' ? current + 1 : Math.max(0, current - 1);
    form.setFieldValue(name, String(next));
  };

  return (
    <form.AppForm>
      <View className="gap-4">
        {Array.from({ length: targetSets }, (_, index) => {
          const doesDataExist = Boolean(currSessionRepsDetails.find((e) => e.set_no === index + 1));
          return (
            <View key={index} className="gap-2">
              <View className="flex-row items-center justify-center gap-3">
                <View className="flex-1">
                  <form.AppField name={`sets[${index}].weight`}>
                    {(field) => (
                      <field.FormTextField
                        label="Weight (Kg)"
                        keyboardType="decimal-pad"
                        editable={!doesDataExist}
                        onChange={() => setChecked((s) => ({ ...s, [index]: !s[index] }))}
                      />
                    )}
                  </form.AppField>
                </View>
                <View className="flex-1">
                  <form.AppField name={`sets[${index}].reps`}>
                    {(field) => (
                      <field.FormTextField
                        label="Reps"
                        keyboardType="number-pad"
                        editable={!doesDataExist}
                        onChange={() => setChecked((s) => ({ ...s, [index]: !s[index] }))}
                      />
                    )}
                  </form.AppField>
                </View>
                <View className="mt-5 flex-row gap-4">
                  <Checkbox
                    className="mt-1 size-6 rounded-full border-primary"
                    iconSize={15}
                    checked={checked[index]}
                    onCheckedChange={() => setChecked((s) => ({ ...s, [index]: !s[index] }))}
                    disabled={doesDataExist}
                  />
                  <Button
                    size="sm"
                    disabled={doesDataExist}
                    onPress={() => handleButtonPress('add', `sets[${index}].reps`, index)}>
                    <Text variant="h3">+</Text>
                  </Button>
                  <Button
                    size="sm"
                    disabled={doesDataExist}
                    onPress={() => handleButtonPress('sub', `sets[${index}].reps`, index)}>
                    <Text variant="h3">-</Text>
                  </Button>
                </View>
              </View>
            </View>
          );
        })}
        <form.SubmitButton
          title={isLast ? 'Finish Workout' : 'Next Exercise'}
          disabled={!Object.values(checked).every((e) => e)}
        />
      </View>
    </form.AppForm>
  );
}

const SkeletonComp = () => {
  return (
    <SafeAreaView className="flex-1">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8">
        <View className="mt-6 flex-row items-center gap-4">
          <Skeleton className="h-[100px] w-[100px] rounded-md" />
          <View className="flex-1 gap-3">
            <View className="gap-1">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-4 w-32" />
            </View>
            <View className="gap-1">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-4 w-40" />
            </View>
          </View>
        </View>
        <Card>
          <CardContent>
            <View className="gap-4">
              {Array.from({ length: 3 }, (_, index) => (
                <View key={index} className="flex-row items-center justify-center gap-3">
                  <View className="flex-1 gap-1">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </View>
                  <View className="flex-1 gap-1">
                    <Skeleton className="h-4 w-12" />
                    <Skeleton className="h-10 w-full" />
                  </View>
                  <View className="mt-5 flex-row items-center gap-4">
                    <Skeleton className="size-6 rounded-full" />
                    <Skeleton className="h-9 w-10" />
                    <Skeleton className="h-9 w-10" />
                  </View>
                </View>
              ))}
              <Skeleton className="h-10 w-full" />
            </View>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Skeleton className="h-60 w-full" />
          </CardContent>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
};
