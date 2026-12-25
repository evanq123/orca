xcrun simctl shutdown $PAD; xcrun simctl boot $PHONE; xcrun simctl bootstatus $PHONE -b >/dev/null
xcrun simctl install $PHONE "$AFTER"; ev $PHONE phone-after; t $PHONE phone-after testPhone; evend phone-after
