/**
 * One document: camera capture, resize, upload, status. Camera-only — no
 * gallery picker exists in this app (D15, and `app.json`'s
 * `blockedPermissions` strips the gallery permissions a library might
 * otherwise pull in) — "a gallery pick is not proof of anything."
 *
 * Longest-edge-1600 resize before upload (docs/RIDER-APP.md R5a) happens
 * here, client-side, before the bytes ever leave the phone; the server's
 * own pipeline re-encodes and strips EXIF on top of that (the M25 rule,
 * one directory over from `image-pipeline.ts`).
 *
 * **Nothing masks an Aadhaar photograph.** The server keeps the image as
 * taken, and both sides of the card print the whole 12-digit number, while
 * the app is only allowed the last four (D12). So the tile for either side
 * says, in a line ABOVE the camera control, to cover the first 8 digits
 * before taking the photo — it is the rider's hand that does the masking, and
 * a sentence read after the shutter is a sentence read too late. It lives
 * here, not on the onboarding screen, so the Account re-upload screen (the
 * same tile) says it too.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { colors, radius, space } from "@/theme";
import { ApiError } from "@/api/http";
import { uploadDocument } from "@/api/documents";
import type { DocumentStatus, RiderDocumentKind, UploadedDocument } from "@/api/types";
import { useT } from "@/i18n";

import { Notice } from "./Notice";
import { Text } from "./Text";

export interface PhotoTileProps {
  kind: RiderDocumentKind;
  label: string;
  status?: DocumentStatus;
  /** The admin's rejection reason, verbatim (CLAUDE.md M22). */
  note?: string | null;
  onUploaded: (doc: UploadedDocument) => void;
}

/** Resize to the longest edge = 1600, preserving aspect ratio either way round. */
async function resizeForUpload(uri: string, width: number, height: number): Promise<string> {
  const longestIsWidth = width >= height;
  const action = longestIsWidth ? { resize: { width: 1600 } } : { resize: { height: 1600 } };
  const result = await ImageManipulator.manipulateAsync(uri, [action], {
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
}

/** Both sides of the card print the full number. */
const AADHAAR_PHOTO_KINDS: readonly RiderDocumentKind[] = ["aadhaar_front", "aadhaar_back"];

export function PhotoTile({ kind, label, status, note, onUploaded }: PhotoTileProps) {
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
      const resizedUri = await resizeForUpload(asset.uri, asset.width, asset.height);
      const uploaded = await uploadDocument(
        kind,
        { uri: resizedUri, name: `${kind}.jpg`, type: "image/jpeg" },
        { onProgress: setProgress },
      );
      onUploaded(uploaded);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That photo couldn't be uploaded — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      {AADHAAR_PHOTO_KINDS.includes(kind) ? <Notice tone="info">{t("identity.aadhaarPhotoCover")}</Notice> : null}
      <Pressable
        onPress={capture}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={status ? `${label}, ${t(`documents.status.${status}`)}` : label}
        accessibilityHint={status ? t("common.retake") : t("common.takePhoto")}
        style={({ pressed }) => [
          styles.tile,
          status ? toneBorder[status] : null,
          pressed && !busy ? styles.pressed : null,
        ]}
      >
        <View style={styles.iconSlot}>
          {busy ? (
            <ActivityIndicator color={colors.pine} />
          ) : (
            <Text variant="h3" color="muted" maxScale={1}>
              {status ? "✓" : "\u{1F4F7}"}
            </Text>
          )}
        </View>
        <View style={styles.text}>
          <Text variant="body">{label}</Text>
          {status ? (
            <Text variant="small" color={toneText[status]}>
              {t(`documents.status.${status}`)}
            </Text>
          ) : (
            <Text variant="small" color="muted">
              {t("common.takePhoto")}
            </Text>
          )}
          {busy ? (
            <Text variant="small" color="muted">
              {`${t("common.uploading")} ${progress}%`}
            </Text>
          ) : null}
        </View>
        {status ? (
          <Text variant="small" color="pine">
            {t("common.retake")}
          </Text>
        ) : null}
      </Pressable>
      {status === "rejected" && note ? (
        <Notice tone="danger">{note}</Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </View>
  );
}

const toneBorder = StyleSheet.create({
  pending: { borderColor: colors.border2 },
  approved: { borderColor: colors.success },
  rejected: { borderColor: colors.terracotta },
});

const toneText = {
  pending: "muted",
  approved: "success",
  rejected: "terracotta",
} as const;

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
