import mongoose from 'mongoose';

const accessControlSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Student reference is required']
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: [true, 'Course reference is required']
    },
    // Restricted Topics (student CANNOT access these)
    restrictedTopics: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Topic'
    }],
    // Restricted Parts (student CANNOT access these)
    restrictedParts: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Part'
    }],
    // Restricted Chapters (student CANNOT access these)
    restrictedChapters: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Chapter'
    }],
    // Access expiry date (optional)
    expiresAt: {
        type: Date,
        default: null
    },
    // Notes about the restriction
    notes: {
        type: String,
        default: '',
        maxlength: [500, 'Notes cannot be more than 500 characters']
    },
    // Who created this access control
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    }
}, {
    timestamps: true
});

// Compound index to ensure one access control per student per course
accessControlSchema.index({ student: 1, course: 1 }, { unique: true });

// Method to check if specific content is restricted
accessControlSchema.methods.isRestricted = function (contentType, contentId) {
    const contentIdStr = contentId.toString();

    switch (contentType) {
        case 'topic':
            return this.restrictedTopics.some(id => id.toString() === contentIdStr);
        case 'part':
            return this.restrictedParts.some(id => id.toString() === contentIdStr);
        case 'chapter':
            return this.restrictedChapters.some(id => id.toString() === contentIdStr);
        default:
            return false;
    }
};

// Method to check if access has expired
accessControlSchema.methods.hasExpired = function () {
    if (!this.expiresAt) return false;
    return new Date() > this.expiresAt;
};

export default mongoose.model('AccessControl', accessControlSchema);
