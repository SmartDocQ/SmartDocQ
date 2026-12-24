const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const UserSession = require("../models/UserSession");
const SharedChat = require("../models/SharedChat");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

async function clearUnverifiedCredentials(user) {
  const passwordRemoved = Boolean(user.password);
  user.password = undefined;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await Promise.all([
    UserSession.deleteMany({ userId: user._id }),
    SharedChat.deleteMany({ createdBy: user._id }),
  ]);
  return passwordRemoved;
}

/**
 * Verifies a Google ID token credential, links or creates the user in the database,
 * and returns { user, passwordRemoved }.
 */
async function verifyGoogleLogin(credential) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    throw new Error("Google Client ID is not configured on the server.");
  }

  // Verify the Google token
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: process.env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  const { sub: googleId, email, email_verified: emailVerified, name, picture } = payload || {};

  if (!email) {
    const err = new Error("Email not provided by Google");
    err.status = 400;
    throw err;
  }

  if (emailVerified !== true) {
    const err = new Error("Google account email is not verified");
    err.status = 403;
    throw err;
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Check if user exists
  let user = await User.findOne({ $or: [{ googleId }, { email: normalizedEmail }] });
  let passwordRemoved = false;

  if (user) {
    if (!user.googleId) {
      if (!user.emailVerified) {
        passwordRemoved = await clearUnverifiedCredentials(user);
      }

      user.googleId = googleId;
      user.authProvider = "google";
      user.emailVerified = true;
      if (picture && !user.avatar) user.avatar = picture;
    } else if (!user.emailVerified && user.googleId === googleId && user.email === normalizedEmail) {
      passwordRemoved = await clearUnverifiedCredentials(user);
      user.emailVerified = true;
    }

    user.lastLogin = new Date();
    await user.save();
  } else {
    // Create new user with Google auth
    user = new User({
      name: name || normalizedEmail.split("@")[0],
      email: normalizedEmail,
      emailVerified: true,
      googleId,
      authProvider: "google",
      avatar: picture || null,
      lastLogin: new Date(),
      isActive: true,
    });
    await user.save();
  }

  return { user, passwordRemoved };
}

module.exports = {
  verifyGoogleLogin,
  googleClient,
};
