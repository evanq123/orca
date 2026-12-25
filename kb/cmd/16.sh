xcrun simctl shutdown $PHONE; xcrun simctl boot $PAD; xcrun simctl bootstatus $PAD -b >/dev/null
xcrun simctl install $PAD "$BEFORE"; ev $PAD pad-before; t $PAD pad-before testHost; evend pad-before > /dev/null
