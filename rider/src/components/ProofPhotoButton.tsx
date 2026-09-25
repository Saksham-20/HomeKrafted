/**
 * One proof-photo capture (pickup / drop / failed-attempt door) — the job
 * screen's version of `PhotoTile`, camera-only for the same reason (D15:
 * "a gallery pick is not proof of anything"), resized to the same
 * longest-edge-1600 before upload. The two differ because a proof upload
 * also carries the GPS fix taken at the same moment
 * (`src/api/jobPhotos.ts`'s `ProofLocation`), which a KYC document has no
 * field for, and because a proof succeeds into "done, move on" rather
 * than staying inline as a re-takeable tile forever.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { colors, radius, space } from "@/theme";
import { useT } from "@/i18n";
import { ApiError } from "@/api/http";
import { uploadJobProof, type UploadableProofStage } from "@/api/jobPhotos";
import { getCurrentFix } from "@/location/service";
import { markProofTaken } from "@/jobs/proofState";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface ProofPhotoButtonProps {
  jobId: string;
  stage: UploadableProofStage;
  label: string;
  onDone: () => void;
}

async function resizeForUpload(uri: string, width: number, height: number): Promise<string> {
  const longestIsWidth = width >= height;
  const action = longestIsWidth ? { resize: { width: 1600 } } : { resize: { height: 1600 } };
  const result = await ImageManipulator.manipulateAsync(uri, [action], {
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
}

export function ProofPhotoButton({ jobId, stage, label, onDone }: ProofPhotoButtonProps) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function capture() {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (permission.status !== "granted") {
      setError(t("common.cameraPermissionNeeded"));
      return;
    }

    const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];

    setBusy(true);
    setProgress(0);
    try {
      const [resizedUri, fix] = await Promise.all([
        resizeForUpload(asset.uri, asset.width, asset.height),
        getCurrentFix(),
      ]);
      await uploadJobProof(
        jobId,
        stage,
        { uri: resizedUri, name: `${stage}.jpg`, type: "image/jpeg" },
        fix ?? undefined,
        { onProgress: setProgress },
      );
      await markProofTaken(jobId, stage);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That photo couldn't be uploaded — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void capture()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t("common.takePhoto")}
        style={({ pressed }) => [styles.tile, pressed && !busy ? styles.pressed : null]}
      >
        <View style={styles.iconSlot}>
          {busy ? <ActivityIndicator color={colors.pine} /> : <Text variant="h3" color="muted" maxScale={1}>{"\u{1F4F7}"}</Text>}
        </View>
        <View style={styles.text}>
          <Text variant="body">{label}</Text>
          {busy ? (
            <Text variant="small" color="muted">{`${t("common.uploading")} ${progress}%`}</Text>
          ) : (
            <Text variant="small" color="muted">
              {t("common.takePhoto")}
            </Text>
          )}
        </View>
      </Pressable>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  tile: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.85 },
  iconSlot: { width: 40, alignItems: "center", justifyContent: "center" },
  text: { flexGrow: 1, flexShrink: 1, gap: 2 },
});
