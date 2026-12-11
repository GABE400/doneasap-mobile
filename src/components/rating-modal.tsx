import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { CheckCircle2, Send, Sparkles, Star, X } from "lucide-react-native";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
} from "@/components/liquid-glass";
import { submitTestimonial } from "@/lib/reviews";

const RATING_LABELS: Record<number, string> = {
  1: "Needs work",
  2: "Could be better",
  3: "Good",
  4: "Great!",
  5: "Love it!",
};

interface RatingModalProps {
  visible: boolean;
  initialRating?: number;
  authorName?: string;
  roleTitle?: string;
  companyName?: string;
  isOnline: boolean;
  onClose: () => void;
  onSubmitted?: (rating: number) => void;
}

export function StarRow({
  rating,
  onSelect,
  size = 30,
}: {
  rating: number;
  onSelect: (stars: number) => void;
  size?: number;
}) {
  return (
    <View style={styles.starRow}>
      {[1, 2, 3, 4, 5].map((value) => {
        const active = value <= rating;
        return (
          <Pressable
            key={value}
            onPress={() => onSelect(value)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Rate ${value} out of 5 stars`}
            style={({ pressed }) => [
              styles.starBtn,
              active && styles.starBtnActive,
              pressed && { transform: [{ scale: 0.92 }] },
            ]}
          >
            <Star
              size={size}
              color={active ? GlassColors.accent : GlassColors.textMuted}
              fill={active ? GlassColors.accent : "transparent"}
              strokeWidth={1.9}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

export function RatingModal({
  visible,
  initialRating = 5,
  authorName = "",
  roleTitle = "",
  companyName = "",
  isOnline,
  onClose,
  onSubmitted,
}: RatingModalProps) {
  const [rating, setRating] = useState(initialRating);
  const [comment, setComment] = useState("");
  const [role, setRole] = useState(roleTitle);
  const [allowPublicDisplay, setAllowPublicDisplay] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (visible) {
      setRating(initialRating >= 1 && initialRating <= 5 ? initialRating : 5);
      setComment("");
      setRole(roleTitle);
      setAllowPublicDisplay(true);
      setSubmitted(false);
    }
  }, [visible, initialRating, roleTitle]);

  const isPositive = rating >= 4;

  const handleSubmit = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to submit your rating and testimonial.");
      return;
    }
    if (!isPositive && comment.trim().length < 4) {
      Alert.alert(
        "Tell us a bit more",
        "Please share a short note on what we can improve so our team can fix it."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitTestimonial({
        rating,
        comment,
        authorName,
        roleTitle: role,
        companyName,
        allowPublicDisplay,
      });
      if (!res.ok) {
        Alert.alert("Could Not Submit", res.error || "Please try again in a moment.");
        return;
      }
      setSubmitted(true);
      onSubmitted?.(rating);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.sheetWrap}
        >
          <GlassCard variant="elevated" radius={26} style={styles.sheet}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetContent}
            >
              <View style={styles.headerRow}>
                <View style={styles.headerTitleWrap}>
                  <View style={styles.iconOrb}>
                    <Sparkles size={15} color={GlassColors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>Rate DoneAsap</Text>
                    <Text style={styles.subtitle}>
                      {isPositive
                        ? "Your review helps other businesses discover DoneAsap"
                        : "Share private feedback directly with our product team"}
                    </Text>
                  </View>
                </View>
                <GlassPill onPress={onClose} style={styles.closePill}>
                  <X size={15} color={GlassColors.text} />
                </GlassPill>
              </View>

              {submitted ? (
                <View style={styles.thankYouWrap}>
                  <View style={styles.successOrb}>
                    <CheckCircle2 size={32} color={GlassColors.success} />
                  </View>
                  <Text style={styles.thankYouTitle}>
                    {isPositive ? "Thank you for the support!" : "Feedback received"}
                  </Text>
                  <Text style={styles.thankYouSub}>
                    {isPositive
                      ? "Your rating and testimonial have been submitted."
                      : "Thanks for letting us know. Our team will review your note right away."}
                  </Text>
                  <GlassButton onPress={onClose} style={{ width: "100%", marginTop: 8 }}>
                    <Text style={styles.primaryBtnText}>Done</Text>
                  </GlassButton>
                </View>
              ) : (
                <>
                  <View style={styles.starsBlock}>
                    <StarRow rating={rating} onSelect={setRating} size={32} />
                    <Text style={styles.ratingLabel}>
                      {rating}/5 · {RATING_LABELS[rating] || ""}
                    </Text>
                  </View>

                  <Text style={styles.label}>
                    {isPositive ? "YOUR TESTIMONIAL (OPTIONAL)" : "WHAT CAN WE IMPROVE? *"}
                  </Text>
                  <GlassInput
                    value={comment}
                    onChangeText={setComment}
                    placeholder={
                      isPositive
                        ? "e.g. DoneAsap saved our team hours on invoicing and POS..."
                        : "Tell us what felt slow, confusing, or missing..."
                    }
                    multiline
                    maxLength={500}
                    style={styles.textArea}
                  />

                  {isPositive ? (
                    <>
                      <Text style={styles.label}>YOUR ROLE / TITLE (OPTIONAL)</Text>
                      <GlassInput
                        value={role}
                        onChangeText={setRole}
                        placeholder="e.g. Founder, Operations Lead"
                      />

                      <View style={styles.switchRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.switchTitle}>Feature on DoneAsap Web</Text>
                          <Text style={styles.switchSub}>
                            Allow displaying your review in our web testimonials section
                          </Text>
                        </View>
                        <Switch
                          value={allowPublicDisplay}
                          onValueChange={setAllowPublicDisplay}
                          trackColor={{
                            false: "rgba(255,255,255,0.14)",
                            true: GlassColors.accent,
                          }}
                          thumbColor={allowPublicDisplay ? GlassColors.accentDark : "#E5E7EB"}
                        />
                      </View>
                    </>
                  ) : null}

                  <GlassButton
                    onPress={handleSubmit}
                    disabled={submitting}
                    style={{ marginTop: 4 }}
                  >
                    {submitting ? (
                      <ActivityIndicator color={GlassColors.accentDark} />
                    ) : (
                      <>
                        <Send size={14} color={GlassColors.accentDark} />
                        <Text style={styles.primaryBtnText}>
                          {isPositive ? "Submit Rating" : "Send Feedback"}
                        </Text>
                      </>
                    )}
                  </GlassButton>
                </>
              )}
            </ScrollView>
          </GlassCard>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 11, 0.78)",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  sheetWrap: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
  },
  sheet: {
    maxHeight: "88%",
  },
  sheetContent: {
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconOrb: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: GlassColors.text,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  subtitle: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  closePill: {
    width: 34,
    height: 34,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  starsBlock: {
    alignItems: "center",
    paddingVertical: 10,
    gap: 8,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: GlassColors.rimSubtle,
  },
  starRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  starBtn: {
    padding: 6,
    borderRadius: 12,
  },
  starBtnActive: {
    backgroundColor: "rgba(250, 204, 21, 0.10)",
  },
  ratingLabel: {
    color: GlassColors.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  label: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginTop: 2,
  },
  textArea: {
    minHeight: 88,
    textAlignVertical: "top",
    paddingTop: 12,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  switchTitle: {
    color: GlassColors.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  switchSub: {
    color: GlassColors.textMuted,
    fontSize: 11.5,
    marginTop: 2,
  },
  primaryBtnText: {
    color: GlassColors.accentDark,
    fontSize: 14.5,
    fontWeight: "800",
  },
  thankYouWrap: {
    alignItems: "center",
    paddingVertical: 16,
    gap: 10,
  },
  successOrb: {
    width: 58,
    height: 58,
    borderRadius: 999,
    backgroundColor: "rgba(52, 211, 153, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  thankYouTitle: {
    color: GlassColors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  thankYouSub: {
    color: GlassColors.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
});
