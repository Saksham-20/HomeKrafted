/**
 * Choosing a profile picture: a photo, or one of sixteen drawn
 * characters.
 *
 * **A photo wins, and the screen says so.** The upload is first, the
 * characters are under an "or", and picking a character never hides the
 * upload — the same order and the same reasoning as `/account/profile` on
 * the web. This is the second-best answer to "who is this", not a
 * substitute for it.
 *
 * **Nothing is ever assigned.** No picture means the initial-letter disc.
 * A face somebody was given is a different object from one they chose,
 * and on a platform whose pitch is that a real person is behind this, an
 * invented one is the wrong trade (the M38b rule, buyer side).
 *
 * **A character is stored in `avatarSrc` like an upload**, as a `.webp`
 * path — which is why this needs no column and no mapper change.
 *
 * **`""` clears, `undefined` does not.** The server reads the empty
 * string as "use no picture"; collapsing the two makes removing a picture
 * impossible, which is the bug the web's `handleSave` comment records.
 */
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import * as ImagePicker from "expo-image-picker";

import { CHEF_CHARACTERS, isChefCharacter } from "@shared/avatars/chef-characters";

import { Button } from "@/components/Button";
import { ImageSlot } from "@/components/ImageSlot";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { ApiError } from "@/platform/http";
import { MAX_UPLOAD_MB, uploadImage } from "@/platform/upload";
import { colors, radius, space } from "@/theme";

export interface AvatarPickerProps {
  /** The stored value: an uploaded URL, a character path, or `""` for none. */
  value: string;
  onChange: (next: string) => void;
  /** The letter shown when there is no picture at all. */
  fallbackLetter: string;
  disabled?: boolean;
}

const CHARACTER_SIZE = 64;

export function AvatarPicker({ value, onChange, fallbackLetter, disabled }: AvatarPickerProps) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const characterChosen = isChefCharacter(value);

  async function pickPhoto() {
    setError(null);
    // Asked at the moment it earns the right — the person has just
    // pressed a button that says what it is for — never on launch.
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(
        permission.canAskAgain
          ? "We need permission to open your photos. Nothing else is read."
          : "Photo access is off for Homekrafted in your phone's settings. You can pick a character below instead.",
      );
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
      // iOS writes HEIC by default and the server's byte sniffer refuses
      // it, so the transcode is asked for here rather than explained in
      // an error afterwards.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (picked.canceled) return;

    const asset = picked.assets[0];
    if (!asset) return;

    setBusy(true);
    setProgress(0);
    try {
      const uploaded = await uploadImage(
        {
          uri: asset.uri,
          // The exact `{ uri, name, type }` triple — a bare string here
          // uploads nothing on a real Android device (see `platform/upload`).
          name: asset.fileName ?? "profile.jpg",
          type: asset.mimeType ?? "image/jpeg",
        },
        "profile",
        { onProgress: setProgress },
      );
      onChange(uploaded.url);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : `We couldn't send that photo. It may be over ${MAX_UPLOAD_MB} MB.`,
      );
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.photoRow}>
        {value ? (
          <ImageSlot src={value} alt="" width={72} shape="circle" style={styles.preview} />
        ) : (
          <View style={styles.letter} accessible accessibilityLabel="No picture chosen">
            <Text variant="h2">{fallbackLetter}</Text>
          </View>
        )}
        <View style={styles.photoActions}>
          <Button variant="secondary" onPress={() => void pickPhoto()} disabled={disabled || busy}>
            {busy ? `Sending${progress === null ? "" : ` ${progress}%`}…` : "Upload a photo"}
          </Button>
          {value ? (
            <Button
              variant="ghost"
              onPress={() => onChange("")}
              disabled={disabled || busy}
            >
              Remove
            </Button>
          ) : null}
        </View>
      </View>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Text variant="small" color="muted">
        or pick a character
      </Text>

      {/* Horizontal, because sixteen 64pt tiles down a phone screen puts
          the form below them off the bottom. The cast order is the
          shared list's, which is deliberate: a first row of six young
          women with long hair has already told most people looking at it
          that this is not for them. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.characters}
      >
        {CHEF_CHARACTERS.map((character) => {
          const selected = value === character.src;
          return (
            <Pressable
              key={character.id}
              onPress={() => onChange(character.src)}
              disabled={disabled || busy}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: disabled || busy }}
              accessibilityLabel={character.label}
              style={[styles.character, selected && styles.characterSelected]}
            >
              <ImageSlot
                src={character.src}
                alt=""
                width={CHARACTER_SIZE}
                shape="circle"
                style={styles.characterImage}
              />
            </Pressable>
          );
        })}
      </ScrollView>

      {characterChosen ? (
        <Text variant="small" color="muted">
          A photo of you is better than a drawing — it is what people look at before ordering.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s3 },
  photoRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  preview: { width: 72, height: 72, borderRadius: 36 },
  letter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  photoActions: { flex: 1, gap: space.s2 },
  characters: { gap: space.s2, paddingVertical: space.s1 },
  character: {
    padding: 3,
    borderRadius: radius.rLg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  characterSelected: { borderColor: colors.pine },
  characterImage: {
    width: CHARACTER_SIZE,
    height: CHARACTER_SIZE,
    borderRadius: CHARACTER_SIZE / 2,
  },
});
