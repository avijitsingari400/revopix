"""Design presets, modifier options and prompt assembly."""


def _d(i, name, category, description, prompt):
    return {"id": i, "name": name, "category": category, "description": description, "prompt": prompt}


DESIGNS = [
    _d("dslr", "Professional DSLR", "Studio", "Crisp 85mm portrait with soft depth of field", "Retouch as a professional full-frame DSLR photograph taken with an 85mm f/1.8 lens: clean detail, shallow depth of field, balanced natural colour"),
    _d("cinematic", "Cinematic Portrait", "Creative", "Film-still mood and directional light", "Restyle as a cinematic film still with directional key light, gentle haze, teal and orange grade and anamorphic bokeh"),
    _d("luxury", "Luxury", "Editorial", "Refined interiors and warm elegance", "Place in an elegant luxury hotel lounge with warm practical lamps, marble and velvet details, high-end editorial finish"),
    _d("studio", "Studio", "Studio", "Seamless backdrop and soft boxes", "Place against a seamless studio backdrop lit with a large softbox and a subtle rim light"),
    _d("fashion", "Fashion", "Editorial", "Bold magazine fashion shoot", "Restyle as a fashion magazine shoot with contemporary styled clothing, sculpted light and a bold minimal set"),
    _d("outdoor", "Outdoor", "Location", "Open-air daylight portrait", "Move outdoors into open shade on a bright day with a softly blurred natural setting"),
    _d("nature", "Nature", "Location", "Forest, greenery and soft sun", "Place in a lush green forest clearing with dappled sunlight and natural depth"),
    _d("city", "Modern City", "Location", "Contemporary skyline backdrop", "Replace the background with a modern city street with glass architecture, softly out of focus"),
    _d("business", "Business Portrait", "Professional", "Ready for a profile or CV", "Make a professional business headshot: smart business attire, bright modern office background, even flattering light"),
    _d("wedding", "Wedding", "Editorial", "Romantic, airy celebration look", "Restyle as fine-art wedding photography with elegant wedding attire, floral decor and airy romantic light"),
    _d("artistic", "Artistic", "Creative", "Painterly colour and texture", "Turn the scene into an artistic portrait with painterly textured background and expressive colour while keeping the face photographic"),
    _d("social", "Social Media", "Creative", "Vibrant, scroll-stopping colour", "Create a vibrant social media portrait with a colourful gradient backdrop, trendy lighting and a clean composition"),
    _d("golden", "Golden Hour", "Location", "Low warm sun and glow", "Relight as golden hour with a low warm sun, soft flare and long gentle shadows"),
    _d("night", "Night", "Location", "City lights and bokeh", "Relight as night photography with colourful city bokeh and a soft fill light on the subject"),
]


def _opts(*pairs):
    return [{"id": k, "name": n, "prompt": p} for k, n, p in pairs]


MODIFIERS = {
    "background": {"label": "Background", "custom": True, "options": _opts(*[
        (k, n, f"replace the background with {p}") for k, n, p in [
            ("nature", "Nature", "a natural landscape"), ("mountains", "Mountains", "a mountain vista"),
            ("beach", "Beach", "a sunny beach and sea"), ("city", "Modern city", "a modern city skyline"),
            ("hotel", "Luxury hotel", "a luxury hotel lobby"), ("studio", "Studio", "a professional studio backdrop"),
            ("office", "Office", "a bright office"), ("garden", "Garden", "a flowering garden"),
            ("architecture", "Architecture", "striking architecture"), ("night", "Night city", "a city at night")]])},
    "clothing": {"label": "Clothing", "custom": True, "options": _opts(*[
        (k, n, f"change the clothing to {p}, keeping the same body shape and pose") for k, n, p in [
            ("suit", "Formal suit", "a well-fitted formal suit"), ("casual", "Casual", "a smart casual outfit"),
            ("traditional", "Traditional", "traditional clothing appropriate to the person"),
            ("business", "Business", "a professional business outfit"), ("fashion", "Fashion", "contemporary fashion clothing"),
            ("wedding", "Wedding", "elegant wedding attire")]])},
    "lighting": {"label": "Lighting", "options": _opts(*[
        (k, n, f"relight with {p}") for k, n, p in [
            ("cinematic", "Cinematic", "cinematic lighting"), ("golden", "Golden hour", "golden hour sunlight"),
            ("softstudio", "Soft studio", "soft studio lighting"), ("daylight", "Natural daylight", "natural daylight"),
            ("dramatic", "Dramatic", "dramatic high-contrast lighting"), ("portrait", "Portrait", "professional portrait lighting"),
            ("night", "Night", "night-time lighting"), ("softshadow", "Soft shadows", "diffused light and soft shadows")]])},
    "style": {"label": "Photo style", "options": _opts(*[
        (k, n, f"use a {p} style") for k, n, p in [
            ("dslr", "DSLR", "DSLR photography"), ("portrait", "Portrait", "professional portrait"),
            ("cinematic", "Cinematic", "cinematic photography"), ("editorial", "Luxury editorial", "luxury editorial"),
            ("fashion", "Fashion", "fashion photography"), ("street", "Street", "street photography"),
            ("wedding", "Wedding", "wedding photography"), ("magazine", "Magazine", "magazine cover photography")]])},
    "color": {"label": "Colour grade", "options": _opts(*[
        (k, n, f"apply {p} colour grading") for k, n, p in [
            ("tealorange", "Teal & orange", "cinematic teal and orange"), ("natural", "Natural", "natural true-to-life"),
            ("cool", "Cool blue", "cool blue"), ("warm", "Warm golden", "warm golden"),
            ("moody", "Moody dark", "moody dark"), ("vintage", "Vintage film", "vintage film"),
            ("pro", "Professional", "polished professional")]])},
}

IDENTITY = {
    "strict": "Keep the person's face exactly as in the input photo: same facial structure, eyes, nose, lips, proportions, skin tone, expression and hairstyle. Keep the same head angle, head size and position in the frame, pose, body proportions and hands.",
    "balanced": "Preserve the person's identity, facial features, skin tone, hairstyle, body proportions and natural hands.",
    "creative": "Keep the person clearly recognisable with natural anatomy.",
}


class BadChoice(ValueError):
    pass


def build_prompt(design_id: str, modifiers: dict, custom: str, preservation: str,
                 has_person: bool, reference: bool, face_reference: bool) -> tuple[str, str]:
    """Return (display name, prompt). design_id 'custom' uses only the visitor's text."""
    custom = custom.strip()
    parts = []
    if design_id == "custom":
        name = "Custom Design"
        if not custom and not any(modifiers.values()):
            raise BadChoice("Describe your design or pick at least one option first.")
    else:
        design = next((d for d in DESIGNS if d["id"] == design_id), None)
        if not design:
            raise BadChoice("Unknown design.")
        name = design["name"]
        parts.append(design["prompt"])
    for key, value in modifiers.items():
        if not value:
            continue
        group = MODIFIERS.get(key)
        if not group:
            raise BadChoice("Unknown option group.")
        option = next((o for o in group["options"] if o["id"] == value), None)
        if option:
            parts.append(option["prompt"])
        elif group.get("custom"):
            parts.append(f"change the {key} to: {value[:200]}")
        else:
            raise BadChoice(f"Unknown {key} option.")
    if custom:
        parts.append(custom)
    text = "Edit the first input photo. " + ". ".join(p.rstrip(". ") for p in parts) + "."
    if has_person:
        text += " " + IDENTITY[preservation]
    else:
        text += " Keep the main subject's shape and details unchanged."
    if face_reference:
        text += " One additional image is a close-up of the same person's face: use it only as an identity reference."
    if reference:
        text += " The last image is a style reference: borrow its look, not its people."
    return name, text
